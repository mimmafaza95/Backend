import { Queue } from "bullmq";
import dotenv from "dotenv";
import { registerQueue } from "./registerQueue.js";
import { startInvoiceGenerateQueue } from "../../worker/invoiceWorker.js";
dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const invoiceQueues = new Map();
const invoiceWorkers = new Map();

export const getInvoiceGenerateQueue = (companyId) => {
  if (!companyId) {
    throw new Error("companyId wajib diisi");
  }

  if (!invoiceQueues.has(companyId)) {
    const queueName = `invoiceGenerate-${companyId}`;
    const queue = new Queue(queueName, { connection });

    invoiceQueues.set(companyId, queue);
    registerQueue(queue);
  }

  // Ensure worker is started (only start once per company)
  if (!invoiceWorkers.has(companyId)) {
    invoiceWorkers.set(companyId, true);
    startInvoiceGenerateQueue(companyId);
  }

  return invoiceQueues.get(companyId);
};
