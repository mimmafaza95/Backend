import { Worker } from "bullmq";
import WhatsappClient from "../helper/WhatsapClient.js";
import dotenv from "dotenv";
import HistoryPayment from "../models/HistoryPayment.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const starterWorkerList = new Map();

export const startWhatsappQueue = (companyId) => {
  if (starterWorkerList.has(companyId)) {
    return;
  }

  const worker = new Worker(
    `whatsappListQueue-${companyId}`,
    async (job) => {
      const { body, token, invoiceId, deviceId } = job.data;

      if (invoiceId) {
        const checkInvoice = await HistoryPayment.findByPk(invoiceId);
        if (!checkInvoice || checkInvoice.status !== "PENDING") {
          console.log(
            `[WhatsappQueue] Invoice ${invoiceId} is no longer PENDING, skipping message.`,
          );
          return {
            success: true,
            message: "Skipped: Invoice not pending",
          };
        }
      }

      const sendMessage = await WhatsappClient.sendMessage(body, token, undefined, deviceId);
      if (!sendMessage?.success) {
        throw new Error(sendMessage?.message || "Gagal mengirim pesan");
      }
      return {
        success: true,
        message: "Successfully",
      };
    },
    {
      connection,
      limiter: {
        max: 1,
        duration: 120000, // 2 menit per company
      },
    },
  );

  worker.on("completed", (job) => {
    console.log(
      `[WhatsappQueue] Job ${job.id} completed for company ${companyId}`,
    );
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[WhatsappQueue] Job ${job?.id} failed for company ${companyId}:`,
      err.message,
    );
  });

  starterWorkerList.set(companyId, worker);
};
