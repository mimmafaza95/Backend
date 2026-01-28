import { Worker } from "bullmq";
import WhatsappClient from "../helper/WhatsapClient.js";
import dotenv from "dotenv";
dotenv.config();

const connection = {
  host: "127.0.0.1",
  port: 6379,
};

const starterWorkerList = new Map();

export const startWhatsappQueue = (companyId) => {
  if (starterWorkerList.has(companyId)) {
    return;
  }

  const worker = new Worker(
    `whatsappListQueue:${companyId}`,
    async (job) => {
      const { body, token } = job.data;
      const sendMessage = await WhatsappClient.sendMessage(body, token);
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
