import Notification from "../models/Notification.js";
import { sendNotifUser } from "./WebPush.js";
import SocketIo from "./Socket-io.js";
import WhatsappClient from "./WhatsapClient.js";
import UserPermissions from "../models/UserPermissions.js";
import WhatsappModule from "../models/WhatsappModule.js";
import TaskAsignUser from "../models/TaskAsignUser.js";
import { stripHtml } from "./HelperAll.js";
import Users from "../models/Users.js";

/**
 * Global helper for sending multi-channel task notifications
 * @param {Object} params
 * @param {String} params.title - Notification title
 * @param {String} params.message - Notification message (can include HTML)
 * @param {String} params.taskId - ID of the task
 * @param {Number} params.senderId - User ID who triggered the action
 * @param {Array<Number>} [params.receiverIds] - Explicit receiver IDs (optional)
 * @param {String} [params.type] - Notification icon/type (success, info, warning)
 * @param {Object} [params.payload] - Additional data for payload
 * @param {Number} [params.vendorId] - Vendor ID for WhatsApp token lookup
 */
export const notifyTaskActivity = async ({
  title,
  message,
  taskId,
  senderId,
  receiverIds = null,
  type = "info",
  payload = {},
  vendorId = null,
}) => {
  try {
    const plainMessage = stripHtml(message);
    let finalReceiverIds = [];

    // If receiverIds not provided, fetch all users assigned to the task
    if (!receiverIds) {
      const assignedUsers = await TaskAsignUser.findAll({
        where: { taskManagementId: taskId },
        attributes: ["userId"],
      });
      finalReceiverIds = assignedUsers.map((au) => au.userId);
    } else {
      finalReceiverIds = Array.isArray(receiverIds)
        ? receiverIds
        : [receiverIds];
    }

    // Always include vendor admin (owner) in notifications if provided
    if (vendorId) {
      finalReceiverIds.push(Number(vendorId));
    }

    // Filter out the person who performed the action and ensure they are numbers
    finalReceiverIds = [...new Set(finalReceiverIds)]
      .map((id) => Number(id))
      .filter((id) => id !== Number(senderId));

    if (finalReceiverIds.length === 0) return;

    // 1. Database Notification
    const dbNotifs = finalReceiverIds.map((userId) => ({
      title,
      description: message,
      slug: "task_management",
      payload: JSON.stringify({ taskId, ...payload }),
      route: `/vendor/task/${taskId}`,
      userId,
    }));
    await Notification.bulkCreate(dbNotifs);

    // 2. Socket.io for Real-time App Updates (UI Refresh)
    finalReceiverIds.forEach((userId) => {
      // General notification event
      SocketIo.emit(`notification_${userId}`, {
        title,
        message: plainMessage,
        type,
        taskId,
        slug: "task_management",
        route: `/vendor/task/${taskId}`,
      });
    });

    // 3. Web & Mobile Push Notifications (FCM / WebPush)
    await sendNotifUser(finalReceiverIds, {
      icon: type === "success" ? "success" : "info",
      title,
      message: plainMessage,
      type: "notif",
      isStore: false,
      isState: false,
      url: `${process.env.HOST_FRONTEND}/vendor/task/${taskId}`,
    });

    // 4. WhatsApp Notification
    if (vendorId && title == 'Tugas Di Tambahkan') {
      const waConfig = await WhatsappModule.findOne({
        where: { userId: vendorId },
      });
      if (waConfig && waConfig.token) {
        for (const userId of finalReceiverIds) {
          const userPerm = await UserPermissions.findOne({ where: { userId } });
          const user = await Users.findByPk(userId, { attributes: ["name"] });

          if (userPerm && userPerm.whatsappNo) {
            await WhatsappClient.sendMessage(
              [
                {
                  number: userPerm.whatsappNo,
                  message: `*${title}*\n\nHalo ${user?.name || "User"},\n${plainMessage}\n\n_Cek detail di aplikasi Wiku._`,
                },
              ],
              waConfig.token,
            );
          }
        }
      }
    }

    return { success: true };
  } catch (error) {
    console.error("❌ notifyTaskActivity Error:", error);
    return { success: false, error: error.toString() };
  }
};
