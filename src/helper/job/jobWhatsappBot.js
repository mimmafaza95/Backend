import { Queue } from "bullmq";
import dotenv from "dotenv";
import { registerQueue } from "./registerQueue.js";
import { startWhatsappQueue } from "../../worker/whatsappBroadcast.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const whatsappListQueues = new Map();

export const getWhatsappQueue = (companyId) => {
  if (!companyId) {
    throw new Error("companyId wajib diisi");
  }

  if (!whatsappListQueues.has(companyId)) {
    const queue = new Queue(`whatsappListQueue-${companyId}`, {
      connection,
    });

    whatsappListQueues.set(companyId, queue);
    registerQueue(queue);
  }

  return whatsappListQueues.get(companyId);
};

export const createJobsWhatsappBroadcast = async (body) => {
  try {
    const { companyId } = body;

    if (!companyId) {
      throw new Error("companyId tidak boleh kosong");
    }

    const whatsappQueue = getWhatsappQueue(companyId);

    startWhatsappQueue(companyId);

    const randomDelay = Math.floor(
      Math.random() * (180000 - 120000) + 120000, // 2–3 menit
    );

    await whatsappQueue.add("whatsapp-broadcast", body, {
      delay: randomDelay,
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 60000,
      },
      removeOnComplete: { count: 50 },
      removeOnFail: { count: 20 },
    });

    console.log(`[JOB] Broadcast job added for company: ${companyId}`);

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

export const createJobsWhatsappSuspend = async (body) => {
  try {
    const { companyId, invoiceId } = body;

    if (!companyId) {
      throw new Error("companyId tidak boleh kosong");
    }

    const whatsappQueue = getWhatsappQueue(companyId);

    startWhatsappQueue(companyId);

    // Random delay 1-3 menit
    const randomDelay = Math.floor(Math.random() * (180000 - 60000) + 60000);

    await whatsappQueue.add("whatsapp-broadcast", body, {
      delay: randomDelay,
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 60000,
      },
      removeOnComplete: { count: 50 },
      removeOnFail: { count: 20 },
    });

    console.log(
      `[JOB] Suspend notification job added for invoice: ${invoiceId}`,
    );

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
