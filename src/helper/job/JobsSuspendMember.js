import { Queue } from "bullmq";
import dotenv from "dotenv";
import { registerQueue } from "./registerQueue.js";
import { startSuspendMember } from "../../worker/notifySuspendMember.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const suspendMemberQueues = new Map();

export const getSuspendMemberQueue = (companyId) => {
  if (!companyId) {
    throw new Error("companyId wajib diisi");
  }

  if (!suspendMemberQueues.has(companyId)) {
    const queue = new Queue(`SuspendMember-${companyId}`, {
      connection,
    });

    suspendMemberQueues.set(companyId, queue);
    registerQueue(queue);
  }

  return suspendMemberQueues.get(companyId);
};

export const createJobsSuspendMember = async (body) => {
  try {
    const { companyId } = body;

    if (!companyId) {
      throw new Error("companyId tidak boleh kosong");
    }

    const suspendQueue = getSuspendMemberQueue(companyId);

    startSuspendMember(companyId);

    const isTrigger = body.type && body.type.startsWith("TRIGGER_");
    const randomDelay = isTrigger
      ? 0
      : Math.floor(Math.random() * (180000 - 120000) + 120000);

    await suspendQueue.add(`SuspendMember-${companyId}`, body, {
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
      message: "Job suspend member berhasil ditambahkan",
    };
  } catch (error) {
    console.log(error);
    return {
      success: false,
      message: error.toString(),
    };
  }
};
