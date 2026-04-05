import Redis from "ioredis";
import { Queue } from "bullmq";
import dotenv from "dotenv";
dotenv.config();
import { startBillingMember } from "./notifyBillingMember.js";
import { startSuspendMember } from "./notifySuspendMember.js";
import { startWhatsappQueue } from "./whatsappBroadcast.js";
import { startWebPushQueue } from "./webPushBroadcast.js";
import { startInvoiceGenerateQueue } from "./invoiceWorker.js";

import { registerQueue } from "../helper/job/registerQueue.js";

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
};

const redis = new Redis(connection);

redis.on("error", (error) => {
  console.log("Redis error", error);
});

// ---------- SCAN HELPER ----------
const scanKeys = async (pattern) => {
  let cursor = "0";
  let keys = [];
  
  do {
    const [nextCursor, result] = await redis.scan(
      cursor,
      "MATCH",
      pattern,
      "COUNT",
      1000,
    );
    cursor = nextCursor;
    keys.push(...result);
  } while (cursor !== "0");

  return keys;
};

// ---------- EXTRACT HELPER ----------
const extractQueueInfo = (key) => {
  const parts = key.split(":");
  if (parts.length < 3) return null;

  const queueFullName = parts[1];
  const hasDashInQueueName = queueFullName.includes("-");
  
  // Format Modern: bull:queueType-companyId:state (atau bull:queueType-companyId:id)
  if (hasDashInQueueName) {
    const dashIndex = queueFullName.indexOf("-");
    const queueType = queueFullName.substring(0, dashIndex);
    const companyId = queueFullName.substring(dashIndex + 1);
    
    const validTypes = ["billingQueue", "SuspendMember", "whatsappListQueue", "webPushQueue", "invoiceGenerate"];
    if (validTypes.includes(queueType)) {
      return {
        queueType: queueType,
        companyId: companyId,
        isLegacy: false,
      };
    }
  }
  
  // Format Legacy: bull:queueType:companyId:state (parts.length >= 4)
  if (parts.length >= 4) {
    return {
      queueType: parts[1],
      companyId: parts[2],
      isLegacy: true,
    };
  }

  return null;
};

// ---------- MAIN INIT ----------
export const initActiveQueuesFromRedis = async () => {
  console.log("🔍 Scanning Redis for active bull-mq queues...");

  const allKeys = await scanKeys("bull:*");
  console.log(`    Found ${allKeys.length} bull keys in total`);

  const handled = new Set();

  for (const key of allKeys) {
    const info = extractQueueInfo(key);
    if (!info) continue;

    const { queueType, companyId, isLegacy } = info;

    if (isLegacy) {
      console.log(`    [Init] Removing legacy queue format: ${queueType}:${companyId}`);
      const legacyPattern = `bull:${queueType}:${companyId}:*`;
      const legacyKeys = await scanKeys(legacyPattern);
      if (legacyKeys.length > 0) {
        await redis.del(...legacyKeys);
      }
      continue;
    }

    const actualName = `${queueType}-${companyId}`;
    if (handled.has(actualName)) continue;
    handled.add(actualName);

    try {
      const queue = new Queue(actualName, { connection });
      
      // 🔥 DAFTARKAN KE DASHBOARD (PENTING!)
      registerQueue(queue);
      
      const counts = await queue.getJobCounts();
      const waiting = counts.waiting || 0;
      const delayed = counts.delayed || 0;
      const active = counts.active || 0;
      const prioritized = counts.prioritized || 0;
      const paused = counts.paused || 0;

      const totalPending = waiting + delayed + active + prioritized + paused;

      if (totalPending > 0) {
        console.log(`    [Init] + ${actualName}: Running (${totalPending} jobs pending/active)`);
        switch (queueType) {
          case "billingQueue": startBillingMember(companyId); break;
          case "SuspendMember": startSuspendMember(companyId); break;
          case "whatsappListQueue": startWhatsappQueue(companyId); break;
          case "webPushQueue": startWebPushQueue(companyId); break;
          case "invoiceGenerate": startInvoiceGenerateQueue(companyId); break;
        }
      } else {
        console.log(`    [Init] . ${actualName}: Registered (Idle)`);
      }
    } catch (err) {
      console.log(`❌ Error processing queue ${actualName}:`, err.message);
    }
  }

  console.log("✅ All active queues restored from Redis and registered to Dashboard");
};
