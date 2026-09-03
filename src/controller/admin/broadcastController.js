import BroadcastBot from "../../models/BroadcastBot.js";
import Users from "../../models/Users.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import * as Sentry from "@sentry/node";
import { Op } from "sequelize";

/**
 * List all broadcast history
 */
export const listBroadcasts = async (req, res) => {
  try {
    const { page = 1, pageSize = 10 } = req.query;

    const broadcasts = await BroadcastBot.findAndCountAll({
      where: { userId: req.userId }, // Admin's broadcasts
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    return res.json({
      success: true,
      data: broadcasts,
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
 * Send WhatsApp Broadcast
 */
export const sendWABroadcast = async (req, res) => {
  const { title, userList, message, targetAll } = req.body;

  try {
    const getDevice = await WhatsappModule.findOne({
      where: { token: process.env.ACCESS_TOKEN_WA },
    });

    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device WhatsApp belum dikonfigurasi",
      });
    }

    if (getDevice.status != 1) {
      return res.status(400).json({
        success: false,
        message: "Device WhatsApp tidak terhubung",
      });
    }

    // Save broadcast record
    const broadcast = await BroadcastBot.create({
      title,
      message,
      memberListId: userList ? userList.toString() : "",
      targetAll: targetAll || false,
      userId: req.userId,
      whatsappModuleId: getDevice.id,
    });

    // Prepare targets
    let targets = [];
    if (targetAll) {
      // Fetch all vendors with WA
      const allVendors = await Users.findAll({
        where: { role: "vendor" },
        include: ["company_information"],
      });
      targets = allVendors
        .filter((v) => v.company_information?.whatsappNo)
        .map((v) => ({
          number: v.company_information.whatsappNo,
          message: message,
        }));
    } else {
      targets = userList.map((num) => ({
        number: num,
        message: message,
      }));
    }

    if (targets.length > 0) {
      await WhatsappClient.sendMessage(targets, process.env.ACCESS_TOKEN_WA, undefined, getDevice.id);
    }

    return res.json({
      success: true,
      message: `Broadcast berhasil dikirim ke ${targets.length} nomor`,
      data: broadcast,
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
 * Delete broadcast record
 */
export const deleteBroadcast = async (req, res) => {
  try {
    const { id } = req.params;
    await BroadcastBot.destroy({ where: { id, userId: req.userId } });
    return res.json({
      success: true,
      message: "Data broadcast berhasil dihapus",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
