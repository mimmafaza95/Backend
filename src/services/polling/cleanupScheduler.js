import cron from "node-cron";
import { Op } from "sequelize";
import Notification from "../../models/Notification.js";
import LogActivity from "../../models/LogActivity.js";
import MemberAlertLog from "../../models/MemberAlertLog.js";

/**
 * Scheduler to cleanup old notifications and activity logs
 * Retention period: 3 months
 * Runs every day at 01:00 AM
 */
export const startCleanupScheduler = () => {
  cron.schedule("0 1 * * *", async () => {
    console.log(
      "[CRON] Start Data Cleanup (Notifications, Activity Logs, Alert Logs)",
    );

    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    try {
      // 1. Cleanup Notifications
      const deletedNotifications = await Notification.destroy({
        where: {
          createdAt: {
            [Op.lt]: threeMonthsAgo,
          },
        },
      });
      console.log(
        `[CRON] Cleanup Notifications: Deleted ${deletedNotifications} records older than 3 months.`,
      );

      // 2. Cleanup Activity Logs
      const deletedLogs = await LogActivity.destroy({
        where: {
          createdAt: {
            [Op.lt]: threeMonthsAgo,
          },
        },
      });
      console.log(
        `[CRON] Cleanup Activity Logs: Deleted ${deletedLogs} records older than 3 months.`,
      );

      const oneMonthAgoAlert = new Date();
      oneMonthAgoAlert.setMonth(oneMonthAgoAlert.getMonth() - 1);

      // 3. Cleanup Member Alert Logs
      const deletedAlertLogs = await MemberAlertLog.destroy({
        where: {
          createdAt: {
            [Op.lt]: oneMonthAgoAlert,
          },
        },
      });
      console.log(
        `[CRON] Cleanup Alert Logs: Deleted ${deletedAlertLogs} records older than 1 months.`,
      );
    } catch (error) {
      console.error("[CRON] Data Cleanup ERROR:", error);
    }
  });
};
