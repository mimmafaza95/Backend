import __dirname from "../../config/dirname.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import * as Sentry from "@sentry/node";
import QRCode from "qrcode";
import WhatsappClient from "../../helper/WhatsapClient.js";
import axios from "axios";

export const getStatusDevice = async (req, res) => {
  try {
    let getDevice = await WhatsappModule.findOne({
      where: {
        token: "wiku_admin_devices",
      },
    });

    if (!getDevice) {
      getDevice = await WhatsappModule.create({
        name: "Admin Wiku",
        number: "0823487234",
        token: "wiku_admin_devices",
        status: 0,
        deviceType: "wiku",
      });
    }

    return res.json({
      success: true,
      status: getDevice.status == 1,
      deviceId: getDevice.id,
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
  let isResponseSent = false; // Untuk menghindari pengiriman response ganda
  try {
    // return res.json(req.userId)
    const getDevice = await WhatsappModule.findOne({
      where: {
        token: "wiku_admin_devices",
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
    const getDevice = await WhatsappModule.findOne({
      where: {
        token: "wiku_admin_devices",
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
