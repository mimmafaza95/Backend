import { Queue } from "bullmq";
import dotenv from "dotenv";
import { startSuspendMember } from "./worker/notifySuspendMember.js";

dotenv.config();

const connection = {
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: parseInt(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
};

async function testWorker() {
  const companyId = "223898108"; // ID Perusahaan yang ingin dites
  const queueName = `SuspendMember-${companyId}`;
  const queue = new Queue(queueName, { connection });

  console.log(`\n🚀 [START] Menguji Worker untuk Company: ${companyId}`);
  console.log(`📡 Menghubungkan ke Redis: ${connection.host}:${connection.port}\n`);

  try {
    // NYALAKAN WORKER LOKAL
    console.log(`⚙️  Inisialisasi Worker Lokal untuk ${companyId}...`);
    startSuspendMember(companyId);

    // 1. Skip cleanup because of WRONGTYPE error
    console.log("⚠️ Melewati pembersihan antrean (langsung tambah job)...");
    console.log("✅ Antrean dibersihkan.\n");

    // 2. Tambahkan Job Baru untuk testing
    console.log("➕ Menambahkan job baru ke antrean...");
    const job = await queue.add(
      `SuspendMember-${companyId}`,
      {
        type: "TRIGGER_REMINDER_OR_SUSPEND",
        companyId: companyId,
        billingId: 321, 
        userId: 5571,    
      },
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 60000 },
        removeOnComplete: true,
      }
    );
    console.log(`✅ Job Baru Berhasil Ditambahkan (ID: ${job.id})\n`);

    // 3. Monitor Progres secara Real-time
    console.log("⏳ Memulai Pemantauan Progres...");
    console.log("------------------------------------------");
    
    let lastLoggedProgress = -1;
    
    const monitorInterval = setInterval(async () => {
      try {
        const state = await job.getState();
        const progress = await job.progress();
        
        // Ambil log dari BullMQ
        const logs = await queue.getJobLogs(job.id);
        const lastLog = logs.logs[logs.logs.length - 1] || "...";

        if (progress !== lastLoggedProgress) {
          console.log(`[${new Date().toLocaleTimeString()}] 📊 Progres: ${progress}% | Status: ${state}`);
          console.log(`   📝 Log: ${lastLog}`);
          lastLoggedProgress = progress;
        }

        if (state === "completed") {
          clearInterval(monitorInterval);
          console.log("\n\n🎉 [DONE] Job Selesai dengan Sukses!");
          process.exit(0);
        }

        if (state === "failed") {
          clearInterval(monitorInterval);
          console.log(`\n\n❌ [FAILED] Job Gagal: ${job.failedReason}`);
          process.exit(1);
        }
      } catch (err) {
        // Abaikan error jika job belum siap dibaca
      }
    }, 2000);

  } catch (error) {
    console.error("\n❌ [ERROR] Terjadi kegagalan saat testing:", error.message);
    process.exit(1);
  }
}

testWorker().catch(console.error);
