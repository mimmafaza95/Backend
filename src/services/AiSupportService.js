import { HfInference } from "@huggingface/inference";
import SupportTicket from "../models/SupportTicket.js";
import SupportMessage from "../models/SupportMessage.js";
import CompanyInformation from "../models/CompanyInformation.js";
import AiInstruction from "../models/AiInstruction.js";
import SocketIo from "../helper/Socket-io.js";
import { Op } from "sequelize";
import dotenv from "dotenv";
import { AI_INSTRUCTIONS } from "../config/ai_instructions.js";

dotenv.config();

const hf = new HfInference(process.env.HUGGING_FACE_API_TOKEN);

class AiSupportService {
  /**
   * Mengirim pesan dari vendor dan memasukkannya ke antrian jika perlu.
   */
  static async handleVendorMessage(companyId, messageContent) {
    // 1. Cari atau buat tiket aktif untuk company ini
    let ticket = await SupportTicket.findOne({
      where: {
        status: { [Op.in]: ["queued", "active"] },
      },
      order: [["createdAt", "DESC"]],
    });

    if (!ticket) {
      ticket = await SupportTicket.create({
        companyId,
        status: "queued",
      });
    }

    // 2. Simpan pesan vendor
    await SupportMessage.create({
      ticketId: ticket.id,
      senderRole: "company",
      content: messageContent,
    });

    // 3. Cek apakah tiket ini bisa diaktifkan
    await this.processQueue();

    // Re-fetch ticket to see if it's active now
    ticket = await SupportTicket.findByPk(ticket.id);

    if (ticket.status === "active") {
      // Cek apakah admin sudah pernah membalas (take over)
      const adminInteracted = await SupportMessage.findOne({
        where: {
          ticketId: ticket.id,
          senderRole: "admin",
        },
      });

      // Jika admin sudah ikut bicara, AI tidak perlu membalas
      if (adminInteracted) {
        return {
          status: "active",
          handledByAdmin: true,
        };
      }

      return await this.generateAiResponse(ticket);
    } else {
      // Hitung posisi antrian
      const queuePos = await SupportTicket.count({
        where: {
          status: "queued",
          queueOrder: { [Op.lt]: ticket.queueOrder },
        },
      });
      return {
        status: "queued",
        message: `Asisten sedang melayani perusahaan lain. Anda berada di antrian nomor ${queuePos + 1}. Mohon tunggu sebentar.`,
        queuePosition: queuePos + 1,
      };
    }
  }

  /**
   * Mengelola antrian: Jika tidak ada tiket 'active', ambil tiket 'queued' tertua.
   */
  static async processQueue() {
    const activeTicket = await SupportTicket.findOne({
      where: { status: "active" },
    });

    if (!activeTicket) {
      const nextInQueue = await SupportTicket.findOne({
        where: { status: "queued" },
        order: [["queueOrder", "ASC"]],
      });

      if (nextInQueue) {
        await nextInQueue.update({ status: "active" });
        // Emit socket event to notify vendor they are now active
        SocketIo.emit(`support_active_${nextInQueue.companyId}`, {
          ticketId: nextInQueue.id,
          status: "active",
        });
        return nextInQueue;
      }
    }
    return activeTicket;
  }

  /**
   * Menghasilkan respon AI untuk tiket yang aktif.
   */
  static async generateAiResponse(ticket) {
    try {
      // Ambil history chat
      const messages = await SupportMessage.findAll({
        where: { ticketId: ticket.id },
        order: [["createdAt", "ASC"]],
        limit: 10,
      });

      const company = await CompanyInformation.findByPk(ticket.companyId);

      // Gunakan instruksi utama dari file config
      let baseInstructions = AI_INSTRUCTIONS;

      // Ambil instruksi tambahan dari database (jika ada)
      const instructionRecord = await AiInstruction.findAll({
        where: { isActive: true },
        order: [["updatedAt", "DESC"]],
      });

      if (instructionRecord && instructionRecord.length > 0) {
        const dynamicInst = instructionRecord
          .map((i) => i.instructions)
          .join("\n");
        baseInstructions += `\n\nINSTRUKSI TAMBAHAN:\n${dynamicInst}`;
      }

      const systemPrompt = `${baseInstructions}\n\nSaat ini Anda berbicara dengan perwakilan dari ${company.name}. Jika Anda tidak bisa membantu, arahkan mereka untuk menunggu admin asli masuk.`;

      const chatHistory = [
        { role: "system", content: systemPrompt },
        ...messages.map((m) => ({
          role: m.senderRole === "company" ? "user" : "assistant",
          content: m.content,
        })),
      ];

      const response = await hf.chatCompletion({
        model: "Qwen/Qwen3-4B-Instruct-2507",
        messages: chatHistory,
        max_tokens: 1000,
        temperature: 0.5,
      });

      const replyText = response.choices[0].message.content;

      const aiMessage = await SupportMessage.create({
        ticketId: ticket.id,
        senderRole: "ai",
        content: replyText,
      });

      // Emit socket event to notify vendor of new AI message
      SocketIo.emit(`support_message_${ticket.companyId}`, aiMessage);

      return {
        status: "active",
        reply: replyText,
      };
    } catch (error) {
      console.error("AI Generation Error:", error);
      return {
        status: "error",
        message: "Maaf, sistem AI sedang mengalami gangguan.",
      };
    }
  }

  /**
   * Menyelesaikan tiket dan memicu antrian berikutnya.
   */
  static async resolveTicket(ticketId) {
    await SupportTicket.update(
      { status: "resolved" },
      { where: { id: ticketId } },
    );
    return await this.processQueue();
  }
}

export default AiSupportService;
