import Redis from "ioredis";
import { Queue } from "bullmq";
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
        isLegacy: false,
      };
    }
  }

  // Old format: bull:queueType:companyId:state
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

  // Ambil semua key yang diawali 'bull:' dalam satu kali scan agar jauh lebih cepat (O(N) vs 24*O(N))
  const allKeys = await scanKeys("bull:*");
  console.log(`    Found ${allKeys.length} bull keys in total`);

  const handled = new Set();

  for (const key of allKeys) {
    const info = extractQueueInfo(key);
    if (!info) continue;

    const { queueType, companyId, isLegacy } = info;

    // Skip legacy format with colon - BullMQ v5 does not allow ':' in queue names
    if (isLegacy) {
      console.log(`    [Init] Skipping legacy queue format (BullMQ v5 incompatible): ${queueType}:${companyId}`);
      // Optionally clean up legacy keys from Redis
      const legacyPattern = `bull:${queueType}:${companyId}:*`;
      const legacyKeys = await scanKeys(legacyPattern);
      if (legacyKeys.length > 0) {
        console.log(`    [Init] Removing ${legacyKeys.length} legacy Redis keys for ${queueType}:${companyId}`);
        await redis.del(...legacyKeys);
      }
      continue;
    }

    const actualName = `${queueType}-${companyId}`;

    if (handled.has(actualName)) continue;
    handled.add(actualName);

    try {
      const queue = new Queue(actualName, { connection });
      
      // Ambil semua hitungan status termasuk yang baru di BullMQ 5
      const counts = await queue.getJobCounts();
      
      const waiting = counts.waiting || 0;
      const delayed = counts.delayed || 0;
      const active = counts.active || 0;
      const prioritized = counts.prioritized || 0;
      const paused = counts.paused || 0;
      const completed = counts.completed || 0;
      const failed = counts.failed || 0;

      const totalPending = waiting + delayed + active + prioritized + paused;
      const totalHistory = completed + failed;

      if (totalPending > 0) {
        console.log(`    [Init] + ${actualName}: Running (${totalPending} jobs pending/active)`);
        
        if (actualName.includes("-")) {
          switch (queueType) {
            case "billingQueue": startBillingMember(companyId); break;
            case "SuspendMember": startSuspendMember(companyId); break;
            case "whatsappListQueue": startWhatsappQueue(companyId); break;
            case "webPushQueue": startWebPushQueue(companyId); break;
          }
        }
      } else {
        // HANYA hapus (obliterate) jika benar-benar tidak ada history (completed/failed)
        // atau jika history-nya sudah sangat sedikit/kosong.
        // Jika ada history tapi tidak ada pending, cukup CLEAN saja agar list tidak penuh tapi data aman.
        
        if (totalHistory === 0) {
          console.log(`    [Init] - ${actualName}: Empty & No History, Obliterating...`);
          try {
            await queue.obliterate({ force: true });
          } catch (e) {
            console.warn(`    [Init] Could not obliterate ${actualName}: ${e.message}`);
          }
        } else {
          console.log(`    [Init] . ${actualName}: Idle (${totalHistory} historical jobs), Cleaning...`);
          // Bersihkan history yang sudah selesai agar list queue tidak berat, tapi jangan OBLITERATE
          // agar nama antrean tetap ada di list jika memang masih relevan.
          // Sisakan history dalam 24 jam atau 1 hari (86400000 ms) agar user bisa inspeksi job.
          await queue.clean(86400000, 1000, "completed");
          await queue.clean(86400000, 1000, "failed");
        }
      }

      await queue.close();
    } catch (err) {
      console.log(`❌ Error processing queue ${actualName}:`, err.message);
    }
  }

  console.log("✅ All active queues restored from Redis");
};
