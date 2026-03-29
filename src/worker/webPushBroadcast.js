import { Worker } from "bullmq";
import { sendNotifUser } from "../helper/WebPush.js";
import LogActivity from "../models/LogActivity.js";
import dotenv from "dotenv";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const starterWorkerList = new Map();

export const startWebPushQueue = (companyId) => {
  if (starterWorkerList.has(companyId)) {
    return;
  }

  const worker = new Worker(
    `webPushQueue-${companyId}`,
    async (job) => {
      const { listUserId, message, logActivityData } = job.data;

      // Catat ke LogActivity terpisah dari main loop agar lebih ringan
      if (logActivityData && logActivityData.length > 0) {
        await LogActivity.bulkCreate(logActivityData);
      }

      const result = await sendNotifUser(listUserId, message);
      if (!result?.success) {
        throw new Error(result?.message || "Gagal mengirim push notifikasi");
      }
      return {
        success: true,
        message: "Successfully sent web push notifications",
      };
    },
    {
      connection,
      limiter: {
        max: 1,
        // Atur agar worker ini hanya memproses 1 job per 2 detik per companyId (beri jarak)
        duration: 2000, 
      },
    },
  );

  worker.on("completed", (job) => {
    console.log(
      `[WebPushQueue] Job ${job.id} completed for company ${companyId}`,
    );
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[WebPushQueue] Job ${job?.id} failed for company ${companyId}:`,
      err.message,
    );
  });

  starterWorkerList.set(companyId, worker);
};
