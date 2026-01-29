import Redis from "ioredis";

import { startBillingMember } from "./notifyBillingMember.js";
import { startSuspendMember } from "./notifySuspendMember.js";
import { startWhatsappQueue } from "./whatsappBroadcast.js";

import { getBillingQueue } from "../helper/job/JobsBilling.js";
import { getSuspendMemberQueue } from "../helper/job/JobsSuspendMember.js";
import { getWhatsappQueue } from "../helper/job/jobWhatsappBot.js";

const redis = new Redis({
  host: "127.0.0.1",
  port: 6379,
});

redis.on("error", (error) => {
  console.error("Redis error", error);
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
      100,
    );
    cursor = nextCursor;
    keys.push(...result);
  } while (cursor !== "0");

  return keys;
};

// ---------- EXTRACT HELPER ----------
const extractQueueInfo = (key) => {
  // Key format could be:
  // New format: bull:billingQueue-223892545:waiting (parts.length = 3)
  // Old format: bull:billingQueue:223892545:waiting (parts.length = 4)
  const parts = key.split(":");

  if (parts.length < 3) return null;

  // New format: bull:queueName-companyId:state
  if (parts.length === 3) {
    const queueFullName = parts[1];
    const dashIndex = queueFullName.indexOf("-");
    if (dashIndex !== -1) {
      return {
        queueType: queueFullName.substring(0, dashIndex),
        companyId: queueFullName.substring(dashIndex + 1),
      };
    }
  }

  // Old format: bull:queueType:companyId:state
  if (parts.length >= 4) {
    return {
      queueType: parts[1],
      companyId: parts[2],
    };
  }

  return null;
};

// ---------- MAIN INIT ----------
export const initActiveQueuesFromRedis = async () => {
  // BullMQ uses different key patterns than Bull
  // BullMQ stores queue data in: bull:{queueName}:waiting, bull:{queueName}:active, etc.
  const patterns = [
    "bull:billingQueue-*:wait",
    "bull:billingQueue-*:active",
    "bull:billingQueue-*:delayed",
    "bull:billingQueue-*:waiting",
    "bull:billingQueue:*:wait",
    "bull:billingQueue:*:active",
    "bull:billingQueue:*:delayed",
    "bull:billingQueue:*:waiting",

    "bull:SuspendMember-*:wait",
    "bull:SuspendMember-*:active",
    "bull:SuspendMember-*:delayed",
    "bull:SuspendMember-*:waiting",
    "bull:SuspendMember:*:wait",
    "bull:SuspendMember:*:active",
    "bull:SuspendMember:*:delayed",
    "bull:SuspendMember:*:waiting",

    "bull:whatsappListQueue-*:wait",
    "bull:whatsappListQueue-*:active",
    "bull:whatsappListQueue-*:delayed",
    "bull:whatsappListQueue-*:waiting",
    "bull:whatsappListQueue:*:wait",
    "bull:whatsappListQueue:*:active",
    "bull:whatsappListQueue:*:delayed",
    "bull:whatsappListQueue:*:waiting",
  ];

  const handled = new Set();

  for (const pattern of patterns) {
    const keys = await scanKeys(pattern);

    for (const key of keys) {
      const info = extractQueueInfo(key);
      if (!info) continue;

      const { queueType, companyId } = info;

      // Skip if companyId is a state keyword
      if (
        [
          "wait",
          "active",
          "delayed",
          "waiting",
          "completed",
          "failed",
        ].includes(companyId)
      ) {
        continue;
      }

      const uniqueKey = `${queueType}:${companyId}`;

      // cegah double init
      if (handled.has(uniqueKey)) continue;
      handled.add(uniqueKey);

      console.log(`🔥 Restore worker → ${queueType} | companyId: ${companyId}`);

      switch (queueType) {
        case "billingQueue":
          getBillingQueue(companyId);
          startBillingMember(companyId);
          break;

        case "SuspendMember":
          getSuspendMemberQueue(companyId);
          startSuspendMember(companyId);
          break;

        case "whatsappListQueue":
          getWhatsappQueue(companyId);
          startWhatsappQueue(companyId);
          break;

        default:
          console.warn("⚠️ Unknown queue type:", queueType);
          break;
      }
    }
  }

  console.log("✅ All active queues restored from Redis");
};
