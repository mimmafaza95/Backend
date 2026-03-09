import cron from "node-cron";
import { runSettlePayment } from "../../controller/scheduleController.js";

/**
 * Scheduler to settle pending balances
 * Runs every day at 02:00 AM
 */
export const startSettlePaymentScheduler = () => {
  cron.schedule("0 14 * * *", async () => {
    console.log("[CRON] Start Settle Payment Process");
    try {
      const settledCount = await runSettlePayment();
      console.log(
        `[CRON] Settle Payment Success: Processed ${settledCount} transactions.`,
      );
    } catch (error) {
      console.error("[CRON] Settle Payment ERROR:", error);
    }
  });
};
