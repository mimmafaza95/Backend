// import client from "../../config/WhatsappApi.js";
import path from "path";
import fs from "fs";
import QRCode from "qrcode";
import WhatsappModule from "../../models/WhatsappModule.js";
import dirName from "../../config/dirname.js";
import * as Sentry from "@sentry/node";
import axios from "axios";
import dotenv from "dotenv";
import __dirname from "../../config/dirname.js";
import {
  sendNotification,
} from "../../helper/HelperAll.js";
import { Op } from "sequelize";
import Member from "../../models/Member.js";
import VendorBilling from "../../models/VendorBilling.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import { sendNotifUser } from "../../helper/WebPush.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import WikuOfficialTemplateService from "../../helper/WikuOfficialTemplateService.js";
dotenv.config();

const APICO_DEFAULT_TEMPLATE = "test_wiku_vendor";

// Register template ke Api.co.id jika belum ada
const registerApicoTemplate = async (token, templateName) => {
  if (!token) return;
  const name = templateName || APICO_DEFAULT_TEMPLATE;
  try {
    // Cek dulu apakah template sudah APPROVED atau PENDING
    const listResp = await axios.get("https://chat.api.co.id/api/v1/public/templates", {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000,
    });
    const existing = (listResp.data?.data || []).find(t => t.template_name === name);
    if (existing && (existing.status === "APPROVED" || existing.status === "PENDING")) {
      console.log(`[Apico] Template "${name}" sudah ${existing.status}, skip`);
      return;
    }

    await axios.request({
      method: "POST",
      url: "https://chat.api.co.id/api/v1/public/templates",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      data: {
        template_name: name,
        language: "id",
        category: "UTILITY",
        body: "Pesan dari Wiku\n\n{{1}}\n\nTerima kasih.",
        variables: ["Isi pesan Anda di sini"],
      },
      timeout: 15000,
    });
    console.log(`[Apico] Template "${name}" berhasil didaftarkan`);
  } catch (err) {
    const respData = err.response?.data;
    const code = respData?.error?.code || "";
    const msg = (respData?.error?.message || "").toLowerCase();
    if (code === "Conflict" || msg.includes("already exists")) {
      console.log(`[Apico] Template "${name}" sudah ada, skip`);
    } else {
      console.error(`[Apico] Gagal daftarkan template "${name}":`, respData || err.message);
    }
  }
};

// Start WhatsApp client
export const startWhatsapp = async (req, res) => {
  const deviceId = req.params.id;
  let isResponseSent = false; // Untuk menghindari pengiriman response ganda
  try {
    const getDevice = await WhatsappModule.findByPk(deviceId);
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
    console.log(options, "ini dia");
    const sendRequest = await axios.request(options);
    const dataResp = sendRequest.data;

    // Case 1: server mengirim string QR (Baileys "qr" atau format lama)
    if (
      dataResp.success &&
      typeof dataResp.data === "string" &&
      dataResp.data.length > 20 &&
      !dataResp.message
    ) {
      const qrCodeImage = await QRCode.toBuffer(dataResp.data);
      res.setHeader("Content-Type", "image/png");
      return res.status(200).send(qrCodeImage);
    }

    // Case 2: device sudah terhubung (auto-login / already connected)
    if (
      dataResp.success &&
      (dataResp.message === "Device already connected" ||
        dataResp.status === "connected")
    ) {
      await WhatsappModule.update({ status: 1 }, { where: { id: deviceId } });
      return res.json({
        success: true,
        message: "Device sudah terhubung",
        status: "connected",
      });
    }

    // Case 3: QR tersedia tapi dibungkus status "qr"
    if (dataResp.success && dataResp.status === "qr" && dataResp.data) {
      const qrCodeImage = await QRCode.toBuffer(dataResp.data);
      res.setHeader("Content-Type", "image/png");
      return res.status(200).send(qrCodeImage);
    }

    return res.json({
      success: dataResp.success,
      message: dataResp.message || "Gagal mendapatkan QR Code",
      status: dataResp.status,
    });
  } catch (error) {
    console.error("Error initializing WhatsApp client:", error);
    if (!isResponseSent) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }
};

export const sendMessage = async (req, res) => {
  const { memberId, message, whatsappDeviceId, type, invoiceId, selectedTemplateId } = req.body;
  try {
    const getMember = await Member.findByPk(memberId);
    const getDevice = await WhatsappModule.findByPk(whatsappDeviceId);
    // return res.json({getMember,getDevice, message})
    if (getMember && getMember?.["whatsappNo"] && getDevice) {
      const target = [
        {
          number: getMember.whatsappNo.toString(),
          message: message,
        },
      ];

      // Handle Apico / General WABA template
      if ((getDevice.deviceType === "apico" || (getDevice.deviceType === "general" && getDevice.isWaba)) && selectedTemplateId) {
        try {
          const { default: MessageTemplate } = await import("../../models/MessageTemplate.js");
          const { default: CompanyInformation } = await import("../../models/CompanyInformation.js");
          const tpl = await MessageTemplate.findByPk(selectedTemplateId);
          if (tpl && tpl.platformType === "apico") {
            const company = await CompanyInformation.findOne({ where: { userId: req.userId } });
            const code = (company?.vendorCode || "").toLowerCase().replace(/[^a-z0-9_]/g, "_");
            target[0].templateName = `msg_${code}_${tpl.id}`;
          }
        } catch (_) {}
      }

      await WhatsappClient.sendMessage(target, getDevice.token, undefined, getDevice.id);

      let listType = ["billing", "more"];
      if (listType.includes(type)) {
        sendNotifUser([getMember.userId], {
          type: type == "billing" ? "notif_billing" : "broadcast_message",
          title: type == "billing" ? "Tagihan Masuk" : "Informasi",
          message: message,
          url: process.env.HOST_FRONTEND + "/member_payment?code=" + invoiceId,
        });
      }

      sendNotification({
        userId: getMember.userId,
        title: type == "billing" ? "Tagihan Masuk" : "Informasi",
        description: message,
        slug: type == "billing" ? "payment_subscription" : "broadcast_message",
        payload: JSON.stringify({
          type: "whatsapp",
          data: {
            memberId: getMember.id,
            message: message,
            whatsappDeviceId: getDevice.id,
          },
          invoiceId: invoiceId,
        }),
        route: "",
      });

      return res.json({
        success: true,
        message: "Pesan sedang di kirim",
      });
    } else {
      return res.json({
        success: false,
        message: "Data tidak di temukan",
      });
    }
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const sendImage = async (req, res) => {
  const imageName = "qrcode.png";
  const imagePath = path.join(dirName, "../qrcode/", imageName);
  const exists = await fs
    .access(imagePath)
    .then(() => true)
    .catch(() => false);
  try {
    if (exists) {
      res.setHeader("Content-Type", "image/png"); // Sesuaikan dengan format gambar Anda

      // Gunakan stream untuk membaca dan mengirim gambar
      const readStream = fs.createReadStream(imagePath);
      readStream.on("error", (err) => {
        console.error("Error reading file:", err);
        res.status(500).send("Error reading image file");
      });
      readStream.pipe(res);
    }
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    console.log(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getDeviceList = async (req, res) => {
  const { search = "", page = 1, pageSize = 5, isAdmin = "false" } = req.query;
  try {
    let whereCondition = {
      userId: req.userId,
    };

    if (isAdmin == "true") {
      whereCondition = {
        [Op.or]: [
          {
            userId: null,
          },
          {
            userId: req.userId,
          },
        ],
        [Op.not]: {
          name: "Official Wiku ID",
        },
      };
    }

    let dataDevice = await WhatsappModule.findAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
      raw: true,
      nest: true,
    });

    for (let i = 0; i < dataDevice.length; i++) {
      try {
        if (dataDevice[i].deviceType == "fonnte") {
          let option = {
            method: "POST",
            url: "https://api.fonnte.com/device",
            headers: {
              Authorization: dataDevice[i].token,
              "Content-Type": "application/json",
            },
          };

          const sendRequest = await axios.request(option);
          if (sendRequest.data.status) {
            dataDevice[i]["device_status"] =
              sendRequest.data.device_status == "connect"
                ? "connect"
                : "disconnect";

            if (sendRequest.data.device_status != "connect") {
              await WhatsappModule.update(
                { status: 0 },
                { where: { id: dataDevice[i].id } },
              );
            } else {
              await WhatsappModule.update(
                { status: 1 },
                { where: { id: dataDevice[i].id } },
              );
            }
          } else {
            dataDevice[i]["device_status"] = "disconnect";
          }
        } else if (dataDevice[i].deviceType == "apico") {
          dataDevice[i]["device_status"] =
            dataDevice[i].status == 1 ? "connect" : "disconnect";
        } else {
          dataDevice[i]["device_status"] =
            dataDevice[i].status == 1 ? "connect" : "disconnect";
        }
      } catch (error) {
        console.log(error);
        dataDevice[i]["device_status"] = "disconnect";
      }
    }

    // Mask token untuk wiku_official
    dataDevice = dataDevice.map(d => {
      if (d.deviceType === 'wiku_official') {
        d.token = '••••••••••••••••';
      }
      return d;
    });

    return res.json({
      success: true,
      data: dataDevice,
      isAdmin,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

function generateRandomString(length) {
  const characters =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const charactersLength = characters.length;
  let randomString = "";

  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * charactersLength);
    randomString += characters[randomIndex];
  }
  return randomString;
}

export const addDeviceWa = async (req, res) => {
  try {
    let { name, number, deviceType, token, phoneNumberId, wabaId, apiUrl, apiMethod, apiHeaders, apiPayloadTemplate, isWaba } = req.body;
    let clientId = generateRandomString(20);

    // ISP owner: tanpa batas. Mitra: maksimal 2 device.
    if (req.role !== "isp") {
      const MITRA_MAX_DEVICE = 2;
      const getDevice = await WhatsappModule.count({
        where: { userId: req.userId },
      });
      if (getDevice >= MITRA_MAX_DEVICE) {
        return res.json({
          success: false,
          message: `Maksimal ${MITRA_MAX_DEVICE} device untuk akun mitra. Hubungi ISP untuk penambahan.`,
        });
      }
    }

    if (deviceType == "fonnte" || deviceType == "official" || deviceType == "apico") {
      clientId = token;
    }
    if (deviceType == "general") {
      clientId = token || generateRandomString(20);
    }
    if (deviceType == "wiku_official") {
      clientId = `wo_${process.env.ACCESS_TOKEN_WA}`;
      // Override number dengan unique ID per device
      number = `wa_${Date.now()}`;
    }

    if (!number) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: [{ path: "number", message: "Nomor whatsapp sudah terdaftar" }],
      });
    }

    if (deviceType != "wiku_official") {
      const cekNumber = await WhatsappModule.findOne({
        where: {
          number: number,
        },
      });

      if (cekNumber) {
        return res.status(400).json({
          success: false,
          message: "SequelizeValidationError",
          error: [{ path: "number", message: "Nomor whatsapp sudah terdaftar" }],
        });
      }
    }

    if (deviceType === "apico" && !wabaId) {
      wabaId = APICO_DEFAULT_TEMPLATE;
    }
    let dataCreate = {
      name,
      number,
      token: clientId.trim(),
      deviceType,
      phoneNumberId: deviceType === "wiku_official" ? null : phoneNumberId,
      wabaId: deviceType === "wiku_official" ? null : wabaId,
      apiUrl: deviceType === "general" ? apiUrl : null,
      apiMethod: deviceType === "general" ? apiMethod : null,
      apiHeaders: deviceType === "general" ? apiHeaders : null,
      apiPayloadTemplate: deviceType === "general" ? apiPayloadTemplate : null,
      isWaba: deviceType === "general" ? (isWaba === true || isWaba === "true" || isWaba === 1) : false,
      status: deviceType == "wiku" ? 0 : 1,
      userId: req.userId,
    };

    if (deviceType == "wiku") {
      try {
        await axios.request({
          method: "POST",
          url: `${process.env.HOST_BACKEND_WHATSAPP}/device_create`,
          headers: { "Content-Type": "application/json" },
          data: { name, number, token: clientId },
        });
      } catch (remoteErr) {
        console.log(`Remote device_create gagal: ${remoteErr?.response?.data?.message || remoteErr.message}. Mengecek apakah nomor sudah ada di remote...`);
        let synced = false;
        try {
          const listResp = await axios.get(`${process.env.HOST_BACKEND_WHATSAPP}/device_list`);
          const existing = listResp.data?.data?.find(d => d.number === number);
          if (existing) {
            clientId = existing.token;
            dataCreate.token = clientId.trim();
            synced = true;
            console.log(`Sinkron: nomor ${number} sudah ada di remote, gunakan token ${clientId}`);
          }
        } catch (listErr) {
          console.log("Gagal mengambil device list dari remote:", listErr.message);
        }
        if (!synced) {
          throw remoteErr;
        }
      }
    }

    await WhatsappModule.create(dataCreate);

    if (deviceType === "apico" && wabaId) {
      await registerApicoTemplate(token, wabaId);
    }

    return res.json({
      success: true,
      message: "Device berhasil di tambahkan",
    });
  } catch (error) {
    console.log(error);
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const updateDevice = async (req, res) => {
  try {
    const id = req.params.id;
    let { name, deviceType, token, phoneNumberId, wabaId, apiUrl, apiMethod, apiHeaders, apiPayloadTemplate, isWaba } = req.body;
    const getWa = await WhatsappModule.findByPk(id);

    if (!getWa) {
      return res.status(404).json({
        success: false,
        message: "Device tidak ditemukan",
      });
    }

    const oldDeviceType = getWa.deviceType;
    const oldToken = getWa.token;

    // ====== Handle perpindahan deviceType ======

    if (oldDeviceType === "wiku" && deviceType === "fonnte") {
      // WIKU → FONNTE: Hapus device lama di whatsapp_api server
      try {
        await axios.request({
          method: "GET",
          url: `${process.env.HOST_BACKEND_WHATSAPP}/logout_whatsapp`,
          headers: { Authorization: oldToken },
        });
      } catch (err) {
        console.log("Logout old wiku device (ignored):", err.message);
      }

      let remoteDeleted = false;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await axios.request({
            method: "DELETE",
            url: `${process.env.HOST_BACKEND_WHATSAPP}/device_delete/${oldToken}`,
            headers: { "Content-Type": "application/json" },
            timeout: 7000,
          });
          remoteDeleted = true;
          break;
        } catch (err) {
          console.error(`Gagal hapus device wiku dari remote (percobaan ${attempt}/2):`, err.message);
          if (attempt === 1) {
            await new Promise(r => setTimeout(r, 1000));
          }
        }
      }
      if (!remoteDeleted) {
        console.error(`Device ${oldToken} gagal dihapus dari remote saat update ke fonnte. Data lokal tetap diupdate.`);
      }

      // Untuk fonnte, token wajib diisi dari frontend
      if (!token) {
        return res.status(400).json({
          success: false,
          message: "Token API wajib diisi untuk device Fonnte",
        });
      }
    } else if (oldDeviceType === "fonnte" && deviceType === "wiku") {
      // FONNTE → WIKU: Buat device baru di whatsapp_api server
      token = generateRandomString(20);
      try {
        await axios.request({
          method: "POST",
          url: `${process.env.HOST_BACKEND_WHATSAPP}/device_create`,
          headers: { "Content-Type": "application/json" },
          data: {
            name,
            number: getWa.number,
            token: token,
          },
        });
      } catch (err) {
        console.error("Failed to create wiku device:", err.message);
        return res.status(500).json({
          success: false,
          message: "Gagal membuat device di server WhatsApp: " + err.message,
        });
      }
    } else if (oldDeviceType === "wiku" && deviceType === "wiku") {
      // WIKU → WIKU: Update nama di whatsapp_api server
      // Token tetap pakai yang lama
      token = oldToken;
      try {
        const checkDevice = await axios.request({
          method: "GET",
          url: `${process.env.HOST_BACKEND_WHATSAPP}/device_get`,
          headers: {
            "Content-Type": "application/json",
            Authorization: oldToken,
          },
        });

        if (checkDevice.data?.data) {
          await axios.request({
            method: "PUT",
            url: `${process.env.HOST_BACKEND_WHATSAPP}/device_update`,
            headers: {
              "Content-Type": "application/json",
              Authorization: oldToken,
            },
            data: { name },
          });
        } else {
          // Device tidak ada di server WA, buat ulang
          token = generateRandomString(20);
          await axios.request({
            method: "POST",
            url: `${process.env.HOST_BACKEND_WHATSAPP}/device_create`,
            headers: { "Content-Type": "application/json" },
            data: {
              name,
              number: getWa.number,
              token: token,
            },
          });
        }
      } catch (err) {
        console.error("Failed to sync wiku device:", err.message);
        // Tetap lanjutkan update lokal dengan token lama
        token = oldToken;
      }
    } else if (oldDeviceType === "wiku" && deviceType === "apico") {
      // WIKU → APICO: Hapus device lama di whatsapp_api server
      try {
        await axios.request({
          method: "GET",
          url: `${process.env.HOST_BACKEND_WHATSAPP}/logout_whatsapp`,
          headers: { Authorization: oldToken },
        });
      } catch (err) {
        console.log("Logout old wiku device (ignored):", err.message);
      }
      let remoteDeleted = false;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await axios.request({
            method: "DELETE",
            url: `${process.env.HOST_BACKEND_WHATSAPP}/device_delete/${oldToken}`,
            headers: { "Content-Type": "application/json" },
            timeout: 7000,
          });
          remoteDeleted = true;
          break;
        } catch (err) {
          console.error(`Gagal hapus device wiku dari remote (percobaan ${attempt}/2):`, err.message);
          if (attempt === 1) {
            await new Promise(r => setTimeout(r, 1000));
          }
        }
      }
      if (!remoteDeleted) {
        console.error(`Device ${oldToken} gagal dihapus dari remote saat update ke apico. Data lokal tetap diupdate.`);
      }
      if (!token) {
        return res.status(400).json({
          success: false,
          message: "Token API wajib diisi untuk device Api.co.id",
        });
      }
    } else if (oldDeviceType === "wiku" && (deviceType === "general" || deviceType === "official" || deviceType === "wiku_official")) {
      // WIKU → GENERAL/OFFICIAL/WIKU_OFFICIAL: Hapus device lama di whatsapp_api server
      try {
        await axios.request({
          method: "GET",
          url: `${process.env.HOST_BACKEND_WHATSAPP}/logout_whatsapp`,
          headers: { Authorization: oldToken },
        });
      } catch (err) {
        console.log("Logout old wiku device (ignored):", err.message);
      }
      let remoteDeleted = false;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await axios.request({
            method: "DELETE",
            url: `${process.env.HOST_BACKEND_WHATSAPP}/device_delete/${oldToken}`,
            headers: { "Content-Type": "application/json" },
            timeout: 7000,
          });
          remoteDeleted = true;
          break;
        } catch (err) {
          console.error(`Gagal hapus device wiku dari remote (percobaan ${attempt}/2):`, err.message);
          if (attempt === 1) {
            await new Promise(r => setTimeout(r, 1000));
          }
        }
      }
      if (!remoteDeleted) {
        console.error(`Device ${oldToken} gagal dihapus dari remote saat update ke ${deviceType}. Data lokal tetap diupdate.`);
      }
      if (!token && deviceType === "official") {
        return res.status(400).json({
          success: false,
          message: "Permanent Access Token wajib diisi untuk device Official",
        });
      }
      if (deviceType === "wiku_official") {
        token = process.env.ACCESS_TOKEN_WA;
      }
    } else if (oldDeviceType === "fonnte" || oldDeviceType === "apico" || oldDeviceType === "general" || oldDeviceType === "official" || oldDeviceType === "wiku_official") {
      // FONNTE/APICO/GENERAL/OFFICIAL/WIKU_OFFICIAL → type lainnya: Tidak perlu sinkronisasi ke whatsapp_api
      // Untuk wiku_official, token selalu wo_ + ACCESS_TOKEN_WA
      if (deviceType === "wiku_official") {
        token = `wo_${process.env.ACCESS_TOKEN_WA}`;
      } else if (!token) {
        token = oldToken;
      }
    } else if (oldDeviceType === "wiku_official" && deviceType !== "wiku_official") {
      // WIKU_OFFICIAL → type lain: perlu token dari user
      if (!token) {
        token = oldToken;
      }
    } else if (oldDeviceType === "apico" && deviceType === "wiku") {
      // APICO → WIKU: Buat device baru di whatsapp_api server
      token = generateRandomString(20);
      try {
        await axios.request({
          method: "POST",
          url: `${process.env.HOST_BACKEND_WHATSAPP}/device_create`,
          headers: { "Content-Type": "application/json" },
          data: {
            name,
            number: getWa.number,
            token: token,
          },
        });
      } catch (err) {
        console.error("Failed to create wiku device:", err.message);
        return res.status(500).json({
          success: false,
          message: "Gagal membuat device di server WhatsApp: " + err.message,
        });
      }
    }

    // Pastikan token tidak pernah null/undefined
    if (!token) {
      token = oldToken;
    }

    // wiku_official selalu pakai token wo_ + ACCESS_TOKEN_WA
    if (deviceType === "wiku_official" && !token) {
      token = `wo_${process.env.ACCESS_TOKEN_WA}`;
    }

    // Default template name untuk apico
    if (deviceType === "apico" && !wabaId) {
      wabaId = APICO_DEFAULT_TEMPLATE;
    }

    // Register template Apico jika deviceType apico
    if (deviceType === "apico") {
      await registerApicoTemplate(token, wabaId);
    }

    await WhatsappModule.update(
      {
        name: name,
        userId: req.userId,
        token,
        phoneNumberId: deviceType === "wiku_official" ? null : phoneNumberId,
        wabaId: deviceType === "wiku_official" ? null : wabaId,
        apiUrl: deviceType === "general" ? apiUrl : null,
        apiMethod: deviceType === "general" ? apiMethod : null,
        apiHeaders: deviceType === "general" ? apiHeaders : null,
        apiPayloadTemplate: deviceType === "general" ? apiPayloadTemplate : null,
        isWaba: deviceType === "general" ? (isWaba === true || isWaba === "true" || isWaba === 1) : false,
        status: deviceType === "wiku" ? 0 : 1,
        deviceType,
      },
      {
        where: {
          id: id,
        },
      },
    );

    return res.json({
      success: true,
      message: "Device berhasil di update",
    });
  } catch (error) {
    console.log(error);
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const deleteDevice = async (req, res) => {
  try {
    const waId = req.params.id;

    const getWa = await WhatsappModule.findByPk(waId);

    if (getWa.deviceType == "wiku") {
      let remoteDeleted = false;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await axios.request({
            method: "DELETE",
            url: `${process.env.HOST_BACKEND_WHATSAPP}/device_delete/${getWa.token}`,
            headers: { "Content-Type": "application/json" },
            timeout: 7000,
          });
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
        console.error(`Device ${getWa.token} gagal dihapus dari remote. Data lokal tetap dihapus. Saat tambah ulang, sistem akan auto-sync.`);
      }
    }

    await WhatsappModule.destroy({
      where: {
        id: waId,
      },
    });
    return res.json({
      success: true,
      message: "Device berhasil di hapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const logoutWhatsapp = async (req, res) => {
  try {
    const deviceId = req.params.id;
    const getDevice = await WhatsappModule.findByPk(deviceId);
    if (!getDevice) {
      return res.status(404).json({
        success: false,
        message: "Device not found",
      });
    }

    if (getDevice.deviceType === "wiku") {
      const options = {
        method: "GET",
        url: `${process.env.HOST_BACKEND_WHATSAPP}/logout_whatsapp`,
        headers: {
          Authorization: getDevice.token,
        },
      };

      const response = await axios.request(options);

      if (response.data.success) {
        await WhatsappModule.update({ status: 0 }, { where: { id: deviceId } });
      }

      return res.json(response.data);
    } else if (getDevice.deviceType === "fonnte") {
      const options = {
        method: "POST",
        url: "https://api.fonnte.com/disconnect",
        headers: {
          Authorization: getDevice.token,
        },
      };

      const response = await axios.request(options);

      // Fonnte usually returns status: true/false
      if (response.data.status) {
        await WhatsappModule.update({ status: 0 }, { where: { id: deviceId } });
      }

      return res.json({
        success: response.data.status,
        message:
          response.data.message ||
          (response.data.status
            ? "Disconnected success"
            : "Failed to disconnect"),
      });
    } else if (getDevice.deviceType === "apico" || getDevice.deviceType === "general") {
      await WhatsappModule.update({ status: 0 }, { where: { id: deviceId } });
      return res.json({
        success: true,
        message: "Device berhasil diputuskan",
      });
    } else {
      return res.status(400).json({
        success: false,
        message: "Unsupported device type",
      });
    }
  } catch (error) {
    console.error("Error logging out WhatsApp device:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const testSendWhatsapp = async (req, res) => {
  const { id } = req.params;
  const { targetNumber, templateName, includeParameters } = req.body;

  try {
    const device = await WhatsappModule.findOne({
      where: {
        id: id,
        userId: req.userId,
      },
    });

    if (!device) {
      return res.status(404).json({
        success: false,
        message: "Device WhatsApp tidak ditemukan",
      });
    }

    const isOfficial = device.deviceType === 'official' || device.deviceType === 'wiku_official';
    
    // Format nomor: hilangkan '+', spasi, dan karakter non-angka
    let formattedNumber = targetNumber.toString().replace(/[^0-9]/g, '');
    
    // Jika dimulai dengan '08...', ubah jadi '628...'
    if (formattedNumber.startsWith('0')) {
      formattedNumber = '62' + formattedNumber.slice(1);
    } 
    // Jika dimulai langsung dengan '8...', tambahkan '62' di depannya
    else if (formattedNumber.startsWith('8')) {
      formattedNumber = '62' + formattedNumber;
    }

    console.log("DEBUG: Mengirim pesan ke nomor:", formattedNumber);

    const resolvedTemplateName = templateName || (device.deviceType === "apico" ? "test_wiku_vendor" : "hello_world");
    const testMessage =
      "*Test Message*\n\nHalo, ini adalah pesan percobaan untuk memastikan koneksi WhatsApp Anda sudah aktif dan berjalan dengan baik. \n\n✅ Koneksi Berhasil!";

    const targetItem = {
      number: formattedNumber,
      message: testMessage,
      templateName: resolvedTemplateName,
      isTest: true,
    };

    if (includeParameters) {
      targetItem.parameters = [
        testMessage.replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024),
      ];
    }

    const target = [targetItem];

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
      message: `Terjadi kesalahan sistem: ${error.message || error.toString()}`,
    });
  }
};

export const checkApicoTemplates = async (req, res) => {
  try {
    const device = await WhatsappModule.findOne({
      where: {
        id: req.params.id,
        userId: req.userId,
        deviceType: { [Op.in]: ["apico", "wiku_official", "official"] },
      },
    });
    if (!device) return res.json({ success: true, hasTemplates: false });

    // wiku_official & official: use Meta Graph API directly
    if (device.deviceType === "wiku_official" || device.deviceType === "official") {
      const result = await WikuOfficialTemplateService.checkTemplates(device.id);
      return res.json({
        success: true,
        hasTemplates: result.templates.length > 0,
        templateNames: result.templates.map(t => t.name),
        templates: result.templates,
      });
    }

    // apico: use Apico API
    const billing = await VendorBilling.findOne({ where: { userId: device.userId } });
    const customNames = [
      billing?.tplBilling,
      billing?.tplDueDate,
      billing?.tplIsolir,
      billing?.tplSuccess,
    ].filter(Boolean);

    const company = await CompanyInformation.findOne({ where: { userId: device.userId } });
    const code = (company?.vendorCode || "").toLowerCase().replace(/[^a-z0-9_]/g, "_");

    const suffixes = ["billing", "due_date", "isolir", "success"];
    const autoNames = suffixes.map(s => `${s}_${code}`);
    const allExpected = [...autoNames, ...customNames];

    const response = await axios.get("https://chat.api.co.id/api/v1/public/templates", {
      headers: { Authorization: `Bearer ${device.token}` },
      timeout: 10000,
    });

    const matched = (response.data?.data || []).filter(t =>
      allExpected.some(p => t.template_name === p || (p && t.template_name.startsWith(p + "_v")))
    );

    return res.json({
      success: true,
      hasTemplates: matched.length > 0,
      templateNames: matched.map(t => t.template_name),
      templates: matched.map(t => ({
        name: t.template_name,
        status: t.status,
        rejectionReason: t.rejection_reason || t.result?.reason || null,
      })),
    });
  } catch (error) {
    console.error("Check templates error:", error);
    return res.json({ success: true, hasTemplates: false });
  }
};
