import Announcement from "../../models/Announcement.js";
import * as Sentry from "@sentry/node";

export const getAnnouncements = async (req, res) => {
  try {
    const data = await Announcement.findAll({
      order: [["createdAt", "DESC"]],
    });
    return res.json({
      success: true,
      data,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const createAnnouncement = async (req, res) => {
  try {
    const { title, content, image, type, targetRole, isActive } = req.body;
    const data = await Announcement.create({
      title,
      content,
      image,
      type,
      targetRole,
      isActive,
    });
    return res.json({
      success: true,
      message: "Pengumuman berhasil dibuat",
      data,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateAnnouncement = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, image, type, targetRole, isActive } = req.body;
    await Announcement.update(
      {
        title,
        content,
        image,
        type,
        targetRole,
        isActive,
      },
      {
        where: { id },
      },
    );
    return res.json({
      success: true,
      message: "Pengumuman berhasil diupdate",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const deleteAnnouncement = async (req, res) => {
  try {
    const { id } = req.params;
    await Announcement.destroy({
      where: { id },
    });
    return res.json({
      success: true,
      message: "Pengumuman berhasil dihapus",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const toggleAnnouncementStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const announcement = await Announcement.findByPk(id);
    if (!announcement) {
      return res.status(404).json({
        success: false,
        message: "Pengumuman tidak ditemukan",
      });
    }
    await announcement.update({ isActive: !announcement.isActive });
    return res.json({
      success: true,
      message: `Pengumuman berhasil ${announcement.isActive ? "diaktifkan" : "dinonaktifkan"}`,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
