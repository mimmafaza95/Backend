import Notification from "../../models/Notification.js";
import Users from "../../models/Users.js";
import * as Sentry from "@sentry/node";
import { sendNotifUser } from "../../helper/WebPush.js";

/**
 * List all notifications (admin view)
 */
export const listNotifications = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = "" } = req.query;

    const notifications = await Notification.findAndCountAll({
      include: [
        {
          model: Users,
          attributes: ["name", "email", "imageProfile"],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    return res.json({
      success: true,
      data: notifications,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Create notification for multiple users or all users
 */
export const createNotification = async (req, res) => {
  const { title, description, route, targetType, targetUsers } = req.body;

  try {
    let userIds = [];

    if (targetType === "all") {
      const allUsers = await Users.findAll({
        attributes: ["id"],
        where: { role: "vendor" },
      });
      userIds = allUsers.map((u) => u.id);
    } else if (
      targetType === "specific" &&
      targetUsers &&
      targetUsers.length > 0
    ) {
      userIds = targetUsers;
    }

    if (userIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No target users selected",
      });
    }

    const notifications = userIds.map((userId) => ({
      title,
      description,
      route: route || "/",
      userId,
    }));

    await sendNotifUser(userIds, {
      title,
      description,
      route,
    });

    await Notification.bulkCreate(notifications);

    return res.json({
      success: true,
      message: `Berhasil mengirim ${userIds.length} notifikasi`,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

/**
 * Delete a notification
 */
export const deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    await Notification.destroy({ where: { id } });
    return res.json({
      success: true,
      message: "Notifikasi berhasil dihapus",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
