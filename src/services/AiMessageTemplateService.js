import { HfInference } from "@huggingface/inference";
import dotenv from "dotenv";

dotenv.config();

const hf = new HfInference(process.env.HUGGING_FACE_API_TOKEN);

class AiMessageTemplateService {
  /**
   * Generates a message template based on user prompt or predefined context.
   * @param {string} prompt - User's instruction for the template.
   * @param {string} type - The type of template (e.g., PENDING, SUCCESS, etc.)
   * @param {string} companyName - Name of the company for context.
   */
  static async generateTemplate(prompt, type, companyName) {
    try {
      const variables = [
        "[nama_pelanggan]",
        "[id_pelanggan]",
        "[wilayah]",
        "[odp]",
        "[paket]",
        "[harga_paket]",
        "[company_email]",
        "[company_whatsapp]",
        "[company_name]",
        "[username]",
        "[password]",
        "[ppn]",
        "[jatuh_tempo]",
        "[tanggal_tagihan]",
        "[total]",
        "[invoice_id]",
        "[status_pembayaran]",
        "[payment_link]",
      ];

      const systemPrompt = `Anda adalah asisten AI yang ahli dalam membuat template pesan WhatsApp untuk bisnis ISP (Internet Service Provider).
Tugas Anda adalah membuat template pesan yang profesional, ramah, dan informatif.

Variabel yang TERSEDIA dan HARUS digunakan sesuai konteks (tuliskan persis seperti ini, termasuk kurung siku):
${variables.join(", ")}

Tipe Pesan: ${type || "Custom"}

Aturan:
1. Berikan HANYA isi pesan template saja. Jangan ada kalimat pembuka seperti "Tentu, ini filenya..." atau penutup.
2. Pastikan menggunakan variabel yang relevan.
3. Gunakan bahasa Indonesia yang baik dan benar.
4. Gunakan format yang rapi (bold, newline, dll sesuai standar WhatsApp).
5. Jangan gunakan variabel yang tidak ada dalam daftar di atas.
6. JANGAN gunakan nama perusahaan secara langsung. Gunakan variable [company_name] sebagai gantinya.`;

      const userMessage = prompt
        ? `Buatlah template pesan WhatsApp untuk tipe ${type || "Custom"} dengan instruksi tambahan: ${prompt}`
        : `Buatlah template pesan WhatsApp yang menarik untuk tipe ${type || "Custom"}.`;

      const response = await hf.chatCompletion({
        model: "Qwen/Qwen3-4B-Instruct-2507",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        max_tokens: 500,
        temperature: 0.7,
      });

      return response.choices[0].message.content.trim();
    } catch (error) {
      console.error("AI Template Generation Error:", error);
      throw new Error("Gagal menghasilkan template AI: " + error.message);
    }
  }
}

export default AiMessageTemplateService;
