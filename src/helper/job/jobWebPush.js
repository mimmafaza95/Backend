import { Queue } from "bullmq";
import dotenv from "dotenv";
import { registerQueue } from "./registerQueue.js";
import { startWebPushQueue } from "../../worker/webPushBroadcast.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const webPushListQueues = new Map();

export const getWebPushQueue = (companyId) => {
  if (!companyId) {
    throw new Error("companyId wajib diisi");
  }

  if (!webPushListQueues.has(companyId)) {
    const queue = new Queue(`webPushQueue-${companyId}`, {
      connection,
    });

    webPushListQueues.set(companyId, queue);
    registerQueue(queue);
  }

  return webPushListQueues.get(companyId);
};

export const createJobsWebPush = async (body) => {
  try {
    const { companyId, listUserId, message } = body;

    if (!companyId) {
      throw new Error("companyId tidak boleh kosong");
    }

    const webPushQueue = getWebPushQueue(companyId);

    // Pastikan worker selalu berjalan
    startWebPushQueue(companyId);

    await webPushQueue.add("webpush-broadcast", body, {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 5000,
      },
      removeOnComplete: { count: 50 },
      removeOnFail: { count: 20 },
      // Hapus delay acak agar langsung diproses (tapi antre oleh limiter worker)
    });

    console.log(`[JOB] WebPush job added for company: ${companyId}`);

    return {
      success: true,
      message: "Jobs berhasil di tambahkan",
    };
  } catch (error) {
    console.log(error);
    return {
      success: false,
      message: error.toString(),
    };
  }
};
