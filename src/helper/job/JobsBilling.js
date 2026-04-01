import { Queue } from "bullmq";
import dotenv from "dotenv";
import { registerQueue } from "./registerQueue.js";
import { startBillingMember } from "../../worker/notifyBillingMember.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const billingQueues = new Map();

export const getBillingQueue = (companyId) => {
  if (!companyId) {
    throw new Error("companyId wajib diisi");
  }

  if (!billingQueues.has(companyId)) {
    const queue = new Queue(`billingQueue-${companyId}`, {
      connection,
    });

    billingQueues.set(companyId, queue);
    registerQueue(queue);
  }

  return billingQueues.get(companyId);
};

export const createJobsBilling = async (body) => {
  try {
    const { companyId } = body;

    if (!companyId) {
      throw new Error("companyId wajib diisi");
    }

    const billingQueue = getBillingQueue(companyId);

    startBillingMember(companyId);

    const isTrigger = body.type && body.type.startsWith("TRIGGER_");
    const randomDelay = isTrigger
      ? 0
      : Math.floor(Math.random() * (180000 - 120000) + 120000);

    await billingQueue.add("billing-notification", body, {
      delay: randomDelay,
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 60000,
      },
      removeOnComplete: { count: 50 },
      removeOnFail: { count: 20 },
    });

    return {
      success: true,
      message: "Job billing berhasil ditambahkan",
    };
  } catch (error) {
    console.error("[createJobsBilling]", error);
    return {
      success: false,
      message: error.message,
    };
  }
};
