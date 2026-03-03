import cron from "node-cron";
import { Op } from "sequelize";
import Notification from "../../models/Notification.js";
import LogActivity from "../../models/LogActivity.js";
import MemberAlertLog from "../../models/MemberAlertLog.js";
import RadiusAuthLog from "../../models/RadiusAuthLog.js";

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

      // 4. Cleanup Radius Auth Logs (Retention: 2 Days)
      const twoDaysAgo = new Date();
      twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
      const deletedRadiusLogs = await RadiusAuthLog.destroy({
        where: {
          createdAt: {
            [Op.lt]: twoDaysAgo,
          },
        },
      });
      console.log(
        `[CRON] Cleanup Radius Auth Logs: Deleted ${deletedRadiusLogs} records older than 2 days.`,
      );
    } catch (error) {
      console.error("[CRON] Data Cleanup ERROR:", error);
    }
  });
};
