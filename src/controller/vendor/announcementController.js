import Announcement from "../../models/Announcement.js";
import * as Sentry from "@sentry/node";

export const getLatestAnnouncement = async (req, res) => {
  try {
    const announcement = await Announcement.findOne({
      where: {
        isActive: true,
        targetRole: "vendor",
      },
      order: [["createdAt", "DESC"]],
    });

    console.log(
      "Latest active announcement fetched:",
      announcement ? announcement.id : "none",
    );

    return res.json({
      success: true,
      data: announcement,
    });
  } catch (error) {
    console.error("Error fetching latest announcement:", error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
