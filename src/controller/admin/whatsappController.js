import __dirname from "../../config/dirname.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import Users from "../../models/Users.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import * as Sentry from "@sentry/node";
import QRCode from "qrcode";
import WhatsappClient from "../../helper/WhatsapClient.js";
import axios from "axios";
import { Op, Sequelize } from "sequelize";

export const getStatusDevice = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = "", type = "" } = req.query;
    const offset = (page - 1) * pageSize;

    let whereCondition = {};
    if (type === "admin") {
      whereCondition = { userId: null };
    } else if (type === "company") {
      whereCondition = { userId: { [Sequelize.Op.ne]: null } };
    }

    if (search) {
      whereCondition = {
        ...whereCondition,
        [Op.or]: [
          { name: { [Op.like]: `%${search}%` } },
          { number: { [Op.like]: `%${search}%` } },
          { deviceType: { [Op.like]: `%${search}%` } },
        ],
      };
    }

    const { count, rows } = await WhatsappModule.findAndCountAll({
      where: whereCondition,
      include: [
        {
          model: Users,
          include: [{ model: CompanyInformation }],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: type === "admin" ? null : parseInt(pageSize),
      offset: type === "admin" ? null : parseInt(offset),
    });

    return res.json({
      success: true,
      data: rows,
      total: count,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const createDevice = async (req, res) => {
  try {
    const { name, number, token, deviceType = "wiku" } = req.body;

    const exist = await WhatsappModule.findOne({ where: { token } });
    if (exist) {
      return res.status(400).json({
        success: false,
        message: "Token sudah digunakan",
      });
    }

    const device = await WhatsappModule.create({
      name,
      number,
      token,
      status: 0,
      deviceType: deviceType,
    });

    // Jalankan di whatsapp_api juga
    await axios.post(`${process.env.HOST_BACKEND_WHATSAPP}/device_create`, {
      name,
      number,
      token,
    });

    return res.json({
      success: true,
      message: "Device berhasil ditambahkan",
      data: device,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const deleteDevice = async (req, res) => {
  try {
    const { id } = req.params;
    const device = await WhatsappModule.findByPk(id);
    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Device tidak ditemukan",
      });
    }

    // Hapus di whatsapp_api juga
    await axios.delete(
      `${process.env.HOST_BACKEND_WHATSAPP}/device_delete/${device.token}`,
    );

    await device.destroy();

    return res.json({
      success: true,
      message: "Device berhasil dihapus",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const startWhatsapp = async (req, res) => {
  let isResponseSent = false;
  try {
    const { token } = req.query;
    const getDevice = await WhatsappModule.findOne({
      where: {
        token: token || "wiku_admin_devices",
      },
    });
    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device not found",
      });
    }

    const options = {
      method: "GET",
      url: `${process.env.HOST_BACKEND_WHATSAPP}/start_whatsapp`,
      headers: {
        Authorization: getDevice.token,
      },
    };
    const sendRequest = await axios.request(options);
    if (sendRequest.data.success) {
      const qrCodeImage = await QRCode.toBuffer(sendRequest.data.data);
      res.setHeader("Content-Type", "image/png");
      return res.status(200).send(qrCodeImage);
    } else {
      return res.json({
        success: false,
        message: "Gagal terhubung",
      });
    }
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error initializing WhatsApp client:", error);
    if (!isResponseSent) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }
};

export const stopWhatsapp = async (req, res) => {
  try {
    const { token } = req.query;
    const getDevice = await WhatsappModule.findOne({
      where: {
        token: token || "wiku_admin_devices",
      },
    });
    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device not found",
      });
    }

    const options = {
      method: "GET",
      url: `${process.env.HOST_BACKEND_WHATSAPP}/logout_whatsapp`,
      headers: {
        Authorization: getDevice.token,
      },
    };
    const sendRequest = await axios.request(options);
    return res.json(sendRequest.data);
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error stopping WhatsApp client:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const sendMessage = async (req, res) => {
  const { userList, message } = req.body;
  try {
    const getDevice = await WhatsappModule.findOne({
      where: {
        token: "wiku_admin_devices",
      },
    });

    if (getDevice.status == 1) {
      let target = userList.map((item) => {
        return {
          number: item,
          message: message,
        };
      });
      await WhatsappClient.sendMessage(target, "wiku_admin_devices");
    }
    return res.json({
      success: true,
      message: "Pesan berhasil di kirim",
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error initializing WhatsApp client:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const sendMessageFollowUp = async (req, res) => {
  const { whatsappNo, message } = req.body;
  try {
    let target = [
      {
        number: whatsappNo,
        message: message,
      },
    ];

    await WhatsappClient.sendMessage(target, "wiku_admin_devices");

    return res.json({
      success: true,
      message: "Pesan berhasil di kirim",
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error initializing WhatsApp client:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
