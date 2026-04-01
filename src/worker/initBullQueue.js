import Redis from "ioredis";
import dotenv from "dotenv";
dotenv.config();
import { startBillingMember } from "./notifyBillingMember.js";
import { startSuspendMember } from "./notifySuspendMember.js";
import { startWhatsappQueue } from "./whatsappBroadcast.js";
import { startWebPushQueue } from "./webPushBroadcast.js";

import { getBillingQueue } from "../helper/job/JobsBilling.js";
import { getSuspendMemberQueue } from "../helper/job/JobsSuspendMember.js";
import { getWhatsappQueue } from "../helper/job/jobWhatsappBot.js";
import { getWebPushQueue } from "../helper/job/jobWebPush.js";


const redis = new Redis({
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: process.env.REDIS_PORT || 6379,
});

redis.on("error", (error) => {
  console.log("Redis error", error);
});

// ---------- SCAN HELPER ----------
const scanKeys = async (pattern) => {
  let cursor = "0";
  let keys = [];
  
  do {
    // Menambahkan logging cursor di sini (sesuai kebutuhan user dan aman secara scope)
    console.log(`    ... Scanning with cursor ${cursor}`);
    
    const [nextCursor, result] = await redis.scan(
      cursor,
      "MATCH",
      pattern,
      "COUNT",
      1000, // Tingkatkan count untuk kecepatan lebih baik pada remote Redis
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
  console.log("🔍 Scanning Redis for active bull-mq queues...");
  
  // Ambil semua key yang diawali 'bull:' dalam satu kali scan agar jauh lebih cepat (O(N) vs 24*O(N))
  const allKeys = await scanKeys("bull:*");
  console.log(`    Found ${allKeys.length} bull keys in total`);

  const handled = new Set();
  const interestingPatterns = [
    /bull:billingQueue-([^:]+):/,
    /bull:billingQueue:([^:]+):/,
    /bull:SuspendMember-([^:]+):/,
    /bull:SuspendMember:([^:]+):/,
    /bull:whatsappListQueue-([^:]+):/,
    /bull:whatsappListQueue:([^:]+):/,
    /bull:webPushQueue-([^:]+):/,
    /bull:webPushQueue:([^:]+):/
  ];

  for (const key of allKeys) {
    const info = extractQueueInfo(key);
    if (!info) continue;

    const { queueType, companyId } = info;

    // Tentukan nama antrean asli di Redis (mendukung format lama ':' dan baru '-')
    const actualName = key.includes(`:${queueType}-${companyId}:`)
      ? `${queueType}-${companyId}`
      : `${queueType}:${companyId}`;

    // Cegah double processing untuk antrean yang sama
    if (handled.has(actualName)) continue;
    handled.add(actualName);

    try {
      const queue = new Queue(actualName, { connection });
      const counts = await queue.getJobCounts(
        "waiting",
        "delayed",
        "active",
        "paused",
      );
      const totalPending =
        counts.waiting + counts.delayed + counts.active + counts.paused;

      if (totalPending > 0) {
        console.log(
          `    [Init] Restoring worker for ${actualName} (${totalPending} jobs pending/active)`,
        );

        // Jika format baru, gunakan helper start worker yang sudah ada
        if (actualName.includes("-")) {
          switch (queueType) {
            case "billingQueue":
              startBillingMember(companyId);
              break;
            case "SuspendMember":
              startSuspendMember(companyId);
              break;
            case "whatsappListQueue":
              startWhatsappQueue(companyId);
              break;
            case "webPushQueue":
              startWebPushQueue(companyId);
              break;
          }
        } else {
          // TODO: handle migrating/starting old format workers if necessary.
          // Untuk sekarang, jika ada job di format lama, biarkan saja (tidak di-obliterate)
          // dan log peringatan.
          console.warn(
            `    [Init] Detected ${totalPending} jobs in OLD format queue ${actualName}. Worker for old format is not started.`,
          );
        }
      } else {
        // Jika benar-benar tidak ada job tertunda/aktif, hapus seluruh queue dari Redis
        console.log(`    [Init] Obliterating idle queue ${actualName} from Redis`);
        try {
          await queue.obliterate({ force: true });
        } catch (obliterateErr) {
          console.warn(
            `    [Init] Could not obliterate ${actualName}:`,
            obliterateErr.message,
          );
        }
      }

      // Close the temporary queue instance to release resources
      await queue.close();
    } catch (err) {
      console.log(`❌ Error processing queue ${actualName}:`, err.message);
    }
  }

  console.log("✅ All active queues restored from Redis");
};
