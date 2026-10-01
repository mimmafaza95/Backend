import __dirname from "../../config/dirname.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import Users from "../../models/Users.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import * as Sentry from "@sentry/node";
import QRCode from "qrcode";
import WhatsappClient from "../../helper/WhatsapClient.js";
import axios from "axios";
import { Op, Sequelize } from "sequelize";
import WhatsappHistory from "../../models/WhatsappHistory.js";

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
    let { name, number, token, deviceType = "wiku", phoneNumberId, wabaId } = req.body;

    const exist = await WhatsappModule.findOne({ where: { token } });
    if (exist) {
      return res.status(400).json({
        success: false,
        message: "Token sudah digunakan",
      });
    }

    // Jalankan di whatsapp_api hanya untuk device wiku
    if (deviceType === 'wiku') {
      try {
        await axios.post(`${process.env.HOST_BACKEND_WHATSAPP}/device_create`, {
          name,
          number,
          token,
        });
      } catch (remoteErr) {
        console.log(`Remote device_create gagal: ${remoteErr?.response?.data?.message || remoteErr.message}. Mengecek apakah nomor sudah ada di remote...`);
        let synced = false;
        try {
          const listResp = await axios.get(`${process.env.HOST_BACKEND_WHATSAPP}/device_list`);
          const existing = listResp.data?.data?.find(d => d.number === number);
          if (existing) {
            token = existing.token;
            synced = true;
            console.log(`Sinkron: nomor ${number} sudah ada di remote, gunakan token ${token}`);
          }
        } catch (listErr) {
          console.log("Gagal mengambil device list dari remote:", listErr.message);
        }
        if (!synced) {
          throw remoteErr;
        }
      }
    }

    const device = await WhatsappModule.create({
      name,
      number,
      token,
      status: deviceType === 'official' || deviceType === 'fonnte' || deviceType === 'apico' ? 1 : 0,
      deviceType: deviceType,
      phoneNumberId,
      wabaId,
      clientId: deviceType === 'official' || deviceType === 'fonnte' || deviceType === 'apico' ? token : null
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
    if (device.deviceType === 'wiku') {
      let remoteDeleted = false;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await axios.delete(
            `${process.env.HOST_BACKEND_WHATSAPP}/device_delete/${device.token}`,
            { timeout: 7000 },
          );
          remoteDeleted = true;
          break;
        } catch (err) {
          console.error(`Gagal hapus device dari remote (percobaan ${attempt}/2):`, err.message);
          if (attempt === 1) {
            await new Promise(r => setTimeout(r, 1000));
          }
        }
      }
      if (!remoteDeleted) {
        console.error(`Device ${device.token} gagal dihapus dari remote. Data lokal tetap dihapus. Saat tambah ulang, sistem akan auto-sync.`);
      }
    }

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
        token: token || process.env.ACCESS_TOKEN_WA,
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
        token: token || process.env.ACCESS_TOKEN_WA,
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
  const { userList, message, template } = req.body;
  try {
    // Cari device admin yang sedang aktif (status 1)
    const getDevice = await WhatsappModule.findOne({
      where: {
        userId: null,
        status: 1
      },
      order: [
        [Sequelize.literal("CASE WHEN deviceType = 'official' OR (deviceType = 'general' AND isWaba = 1) THEN 1 ELSE 2 END"), 'ASC']
      ]
    });

    if (getDevice) {
      let target = userList.map((item) => {
        return {
          number: item,
          message: message,
          templateName: template || (getDevice.deviceType === 'official' || (getDevice.deviceType === 'general' && getDevice.isWaba) ? {
            name: "hello_world",
            language: { code: "en_US" }
          } : null)
        };
      });
      await WhatsappClient.sendMessage(target, getDevice.token, undefined, getDevice.id);
      return res.json({
        success: true,
        message: "Pesan berhasil di kirim",
      });
    } else {
      return res.status(400).json({
        success: false,
        message: "Tidak ada device admin yang aktif",
      });
    }
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error sending admin message:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const sendMessageFollowUp = async (req, res) => {
  const { whatsappNo, message, template } = req.body;
  try {
    let target = [
      {
        number: whatsappNo,
        message: message,
        templateName: 'penagihan'
      },
    ];

    await WhatsappClient.sendDirectOfficialAdminMessage(target);

    return res.json({
      success: true,
      message: "Pesan berhasil di kirim",
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("Error sending follow up message:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const testSendWhatsapp = async (req, res) => {
  const { id } = req.params;
  const { targetNumber } = req.body;

  try {
    const device = await WhatsappModule.findByPk(id);

    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Device WhatsApp tidak ditemukan",
      });
    }

    const isOfficial = device.deviceType === 'official';
    const target = [
      {
        number: targetNumber.toString(),
        message:
          "*Wiku Admin Test Message*\n\nHalo, ini adalah pesan percobaan untuk memastikan koneksi WhatsApp Admin di Wiku sudah aktif.\n\n✅ Koneksi Berhasil!",
        templateName: null
      },
    ];

    const response = await WhatsappClient.sendMessage(target, device.token, undefined, device.id);

    if (response.success) {
      return res.json({
        success: true,
        message: "Pesan percobaan berhasil dikirim!",
      });
    } else {
      return res.status(400).json({
        success: false,
        message: `Gagal mengirim pesan: ${response.message || "Pastikan device terhubung"}`,
      });
    }
  } catch (error) {
    console.error("WhatsApp Test Error:", error);
    return res.status(500).json({
      success: false,
      message: `Terjadi kesalahan sistem: ${error.message}`,
    });
  }
};

export const getWhatsappHistory = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = "", status = "" } = req.query;
    const offset = (page - 1) * pageSize;

    let whereCondition = {};
    if (search) {
      whereCondition = {
        [Op.or]: [
          { from: { [Op.like]: `%${search}%` } },
          { to: { [Op.like]: `%${search}%` } },
          { message: { [Op.like]: `%${search}%` } },
        ],
      };
    }

    if (status) {
      whereCondition.status = status;
    }

    const { count, rows } = await WhatsappHistory.findAndCountAll({
      where: whereCondition,
      include: [
        {
          model: WhatsappModule,
          attributes: ['name', 'number', 'deviceType']
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: parseInt(pageSize),
      offset: parseInt(offset),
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
