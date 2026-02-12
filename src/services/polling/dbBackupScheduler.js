import cron from "node-cron";
import { backupAndUploadToDrive } from "../../helper/dbBackupDrive.js";
import path from "path";
import fs from "fs";

export const startDbBackupScheduler = () => {
  // Jalankan setiap hari jam 03:00 pagi
  cron.schedule(
    "0 3 * * *",
    async () => {
      console.log(
        "[Scheduler] Running daily database backup to Google Drive...",
      );

      // Pastikan token.json ada
      const tokenPath = path.join(process.cwd(), "token.json");
      if (!fs.existsSync(tokenPath)) {
        console.error(
          "[Scheduler] Backup failed: token.json not found. Manual authentication required.",
        );
        return;
      }

      try {
        await backupAndUploadToDrive();
        console.log("[Scheduler] Database backup completed successfully.");
      } catch (error) {
        console.error("[Scheduler] Database backup failed:", error);
      }
    },
    {
      scheduled: true,
      timezone: "Asia/Jakarta",
    },
  );

  console.log(
    "[Scheduler] Database Backup Scheduler initialized (Daily at 03:00 AM)",
  );
};
