import WhatsappModule from "../../models/WhatsappModule.js";
import * as Sentry from "@sentry/node";
import WhatsappHistory from "../../models/WhatsappHistory.js";
import SocketManager from "../../helper/Socket-io.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Users from "../../models/Users.js";
import Member from "../../models/Member.js";
import Vendor from "../../models/Vendor.js";
import { Op } from "sequelize";
import { resolveWaToken, downloadAndStoreWaMedia } from "../../helper/WaMediaHelper.js";

export const verifyWebhook = async (req, res) => {
  console.log("Incoming Webhook Verification Request:", req.query);
  const verify_token = process.env.WA_WEBHOOK_VERIFY_TOKEN || "isp_webhook_token";
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode && token) {
    if (mode === "subscribe" && token === verify_token) {
      console.log("WEBHOOK_VERIFIED");
      return res.status(200).send(challenge);
    } else {
      console.log("WEBHOOK_VERIFICATION_FAILED: Token mismatch");
      return res.sendStatus(403);
    }
  }
  
  console.log("WEBHOOK_VERIFICATION_FAILED: Missing mode or token");
  return res.sendStatus(400);
};

// Normalisasi nomor ke format 62xxxxxxxx (tanpa 0, +, atau karakter non-digit).
const normalizeNumber = (num) => {
  if (!num) return null;
  let clean = String(num).replace(/\D/g, "");
  if (!clean) return null;
  if (clean.startsWith("0")) clean = "62" + clean.slice(1);
  else if (!clean.startsWith("62")) clean = "62" + clean;
  return clean;
};

// Jendela waktu riwayat pesan keluar yang dianggap masih relevan untuk
// tie-break routing balasan. Riwayat lebih lama dari ini tidak dipakai lagi.
const ROUTING_HISTORY_DAYS = 90;

// Ambil inbox admin (nomor resmi bersama) sebagai tujuan akhir untuk chat
// yang tidak bisa dipastikan pemiliknya.
const getAdminInbox = () =>
  WhatsappModule.findOne({
    where: { deviceType: "waba_official", userId: null },
    include: { model: Users, include: { model: CompanyInformation } },
  });

// Cari device waba_official milik sebuah user/company (prioritaskan yang aktif).
const findSharedOfficialDevice = (userId) =>
  WhatsappModule.findOne({
    where: { userId, deviceType: "waba_official" },
    order: [["status", "DESC"], ["id", "ASC"]],
    include: { model: Users, include: { model: CompanyInformation } },
  });

// Nomor resmi (waba_official) dipakai bersama oleh banyak company, jadi
// phoneNumberId tidak bisa dipakai untuk menentukan device tujuan.
// Routing dilakukan dari identitas pengirim:
// nomor pengirim -> member -> vendor -> company -> device waba_official company tsb.
const resolveSharedOfficialIncomingDevice = async (from) => {
  const target = normalizeNumber(from);
  if (!target) return null;

  // Cocokkan berdasarkan 8 digit terakhir nomor agar kebal perbedaan format
  // penyimpanan (08xxx, 62xxx, +62xxx, spasi/tanda hubung) & kurangi collision.
  const suffix = target.slice(-8);

  // 1. Cari member berdasarkan nomor whatsapp pengirim.
  const members = await Member.findAll({
    where: { whatsappNo: { [Op.like]: `%${suffix}` } },
    attributes: ["vendorId"],
  });
  const vendorIds = [...new Set(members.map((m) => m.vendorId).filter(Boolean))];

  let candidateUserIds = [];
  if (vendorIds.length) {
    // 2. Member tersebut company-nya apa?
    const vendors = await Vendor.findAll({
      where: { id: { [Op.in]: vendorIds } },
      attributes: ["companyInformationId"],
    });
    const companyIds = [...new Set(vendors.map((v) => v.companyInformationId).filter(Boolean))];
    if (companyIds.length) {
      const companies = await CompanyInformation.findAll({
        where: { id: { [Op.in]: companyIds } },
        attributes: ["userId"],
      });
      candidateUserIds = [...new Set(companies.map((c) => c.userId).filter(Boolean))];
    }
  }

  // 3. Satu company jelas -> langsung pakai device waba_official miliknya.
  if (candidateUserIds.length === 1) {
    return (await findSharedOfficialDevice(candidateUserIds[0])) || getAdminInbox();
  }

  // 4. Cocok di lebih dari satu company (kebetulan 8 digit sama) ->
  //    tentukan lewat riwayat pesan keluar terakhir ke nomor pengirim ini.
  if (candidateUserIds.length > 1) {
    const since = new Date(Date.now() - ROUTING_HISTORY_DAYS * 24 * 60 * 60 * 1000);
    const lastOutgoing = await WhatsappHistory.findOne({
      where: {
        isIncoming: false,
        to: { [Op.like]: `%${suffix}` },
        createdAt: { [Op.gte]: since },
      },
      include: {
        model: WhatsappModule,
        required: true,
        where: {
          deviceType: "waba_official",
          userId: { [Op.in]: candidateUserIds },
        },
        include: { model: Users, include: { model: CompanyInformation } },
      },
      order: [["createdAt", "DESC"]],
    });

    if (lastOutgoing?.whatsapp_module) return lastOutgoing.whatsapp_module;
  }

  // 5. Bukan member siapa pun / tidak bisa dipastikan: inbox admin,
  //    agar chat tidak salah menempel ke device company tertentu.
  return getAdminInbox();
};

export const receiveWebhook = async (req, res) => {
  try {
    const body = req.body;
    console.log("Incoming Webhook Payload:", JSON.stringify(body, null, 2));

    if (body.object) {
      if (
        body.entry &&
        body.entry[0].changes &&
        body.entry[0].changes[0] &&
        body.entry[0].changes[0].value.messages &&
        body.entry[0].changes[0].value.messages[0]
      ) {
        const message = body.entry[0].changes[0].value.messages[0];
        const from = message.from; // User's number
        let textContent = message.text?.body || "";
        let msgType = message.type || 'text';
        let mediaUrl = null;
        let mimeType = null;

        // Handle image/video/document
        if (message.image) {
          msgType = 'image';
          mediaUrl = `https://graph.facebook.com/v22.0/${message.image.id}`;
          mimeType = message.image.mime_type || 'image/jpeg';
          textContent = message.image.caption || '[Gambar]';
        } else if (message.video) {
          msgType = 'video';
          mediaUrl = `https://graph.facebook.com/v22.0/${message.video.id}`;
          mimeType = message.video.mime_type || 'video/mp4';
          textContent = message.video.caption || '[Video]';
        } else if (message.document) {
          msgType = 'document';
          mediaUrl = `https://graph.facebook.com/v22.0/${message.document.id}`;
          mimeType = message.document.mime_type || 'application/octet-stream';
          textContent = message.document.filename || '[Dokumen]';
        }
        const phoneNumberId = body.entry[0].changes[0].value.metadata.phone_number_id;
        const displayPhoneNumber = body.entry[0].changes[0].value.metadata.display_phone_number;

        // ── STEP 1: Assign ke SEMUA device yang punya phoneNumberId cocok ──
        // Setiap device official sudah pasti unik per phoneNumberId, jadi langsung assign.
        const allMatchingDevices = await WhatsappModule.findAll({
          where: { phoneNumberId: phoneNumberId },
          include: {
            model: Users,
            include: { model: CompanyInformation }
          }
        });

        // Track vendorCode yang sudah di-emit supaya tidak duplikat
        const emittedVendorCodes = new Set();

        // ── Salin media ke storage permanen (gallery) saat webhook masuk ──
        // Meta hanya menyimpan media dalam jendela waktu terbatas, jadi kalau
        // tidak disalin sekarang, gambarnya akan hilang beberapa hari kemudian.
        let storedMediaUrl = null;
        if (mediaUrl && ["image", "video", "document"].includes(msgType)) {
          const mediaToken = phoneNumberId === process.env.PHONE_NUMBER_ID
            ? process.env.ACCESS_TOKEN_WA
            : resolveWaToken(allMatchingDevices[0]);
          const stored = await downloadAndStoreWaMedia({ mediaUrl, mimeType, token: mediaToken });
          if (stored.success) {
            storedMediaUrl = stored.url;
          } else {
            console.warn(`Gagal menyimpan media ${mediaUrl} ke gallery: ${stored.message}`);
          }
        }

        for (const device of allMatchingDevices) {
          const savedMessage = await WhatsappHistory.create({
            whatsapp_module_id: device.id,
            from: from,
            to: displayPhoneNumber || device.number,
            message: textContent || '[Media]',
            messageId: allMatchingDevices.length > 1
              ? message.id + '_' + device.id  // unique per device
              : message.id,
            type: msgType,
            isIncoming: true,
            status: 'read',
            rawResponse: JSON.stringify({ mediaUrl, storedUrl: storedMediaUrl, mimeType, messageType: msgType })
          });

          const vendorCode = device?.user?.company_information?.vendorCode;
          const eventName = vendorCode ? `whatsapp:new-message:${vendorCode}` : "whatsapp:new-message";

          // Emit per vendorCode (hindari duplikat jika beberapa device 1 vendor)
          if (!emittedVendorCodes.has(eventName)) {
            SocketManager.emit(eventName, savedMessage);
            emittedVendorCodes.add(eventName);
          }

          // Emit ke admin dashboard juga
          if (device.deviceType === 'waba_official' || device.userId === null) {
            SocketManager.emit("whatsapp:new-message", savedMessage);
          }
        }

        // ── STEP 2: Kalau phoneNumberId = env (shared waba_official), resolve ke company yang tepat ──
        // Ini supaya chat juga masuk ke device waba_official company yang benar,
        // bukan hanya ke admin inbox.
        if (phoneNumberId === process.env.PHONE_NUMBER_ID) {
          const sharedOfficialDevice = await resolveSharedOfficialIncomingDevice(from);
          if (sharedOfficialDevice && !allMatchingDevices.find(d => d.id === sharedOfficialDevice.id)) {
            // Device waba_official belum diassign di step 1 (kasus: device punya phoneNumberId berbeda dari env)
            const savedMessage = await WhatsappHistory.create({
              whatsapp_module_id: sharedOfficialDevice.id,
              from: from,
              to: displayPhoneNumber || sharedOfficialDevice.number,
              message: textContent || '[Media]',
              messageId: message.id,
              type: msgType,
              isIncoming: true,
              status: 'read',
              rawResponse: JSON.stringify({ mediaUrl, storedUrl: storedMediaUrl, mimeType, messageType: msgType })
            });

            const vendorCode = sharedOfficialDevice?.user?.company_information?.vendorCode;
            const eventName = vendorCode ? `whatsapp:new-message:${vendorCode}` : "whatsapp:new-message";
            if (!emittedVendorCodes.has(eventName)) {
              SocketManager.emit(eventName, savedMessage);
              emittedVendorCodes.add(eventName);
            }
            SocketManager.emit("whatsapp:new-message", savedMessage);
          }
        }
      }

      // Handle Status Updates (sent, delivered, read)
      if (
        body.entry &&
        body.entry[0].changes &&
        body.entry[0].changes[0] &&
        body.entry[0].changes[0].value.statuses &&
        body.entry[0].changes[0].value.statuses[0]
      ) {
        const statusObj = body.entry[0].changes[0].value.statuses[0];
        const status = statusObj.status; // sent, delivered, read
        const messageId = statusObj.id;

        const getHistory = await WhatsappHistory.findOne({
          where: { messageId: messageId },
          include: {
            model: WhatsappModule,
            include: {
              model: Users,
              include: { model: CompanyInformation }
            }
          }
        });

        if (getHistory) {
          await getHistory.update({ status: status });

          // Emit status update via socket
          const vendorCode = getHistory.whatsapp_module?.user?.company_information?.vendorCode;
          const eventName = vendorCode ? `whatsapp:status-update:${vendorCode}` : "whatsapp:status-update";
          
          SocketManager.emit(eventName, {
            messageId: messageId,
            status: status,
            contactNumber: getHistory.to
          });
        }
      }
      res.sendStatus(200);
    } else {
      res.sendStatus(404);
    }
  } catch (error) {
    console.error("Webhook Error:", error);
    Sentry.captureException(error);
    res.sendStatus(500);
  }
};

export const handleFacebookCallback = async (req, res) => {
  try {
    const { accessToken: tokenManual, code, deviceId } = req.body;
    const axios = (await import("axios")).default;

    let accessToken = tokenManual || code;

    // 1. Jika menerima 'code' (dari response_type: code), tukar dulu menjadi access_token
    if (code) {
      const exchangeResponse = await axios.get(`https://graph.facebook.com/v22.0/oauth/access_token`, {
        params: {
          client_id: process.env.FB_APP_ID,
          client_secret: process.env.FB_APP_SECRET,
          code: code
        }
      });
      accessToken = exchangeResponse.data.access_token;
    }

    if (!accessToken) {
        return res.status(400).json({ success: false, message: "Akses token atau kode tidak valid" });
    }

    // DEBUG: Cek izin (scopes) yang ada di token ini
    try {
        const debugToken = await axios.get(`https://graph.facebook.com/debug_token`, {
            params: {
                input_token: accessToken,
                access_token: `${process.env.FB_APP_ID}|${process.env.FB_APP_SECRET}`
            }
        });
        console.log("Token Scopes:", debugToken.data.data.scopes);
    } catch (e) {
        console.log("Gagal debug token:", e.message);
    }

    // 2. Ambil detail WABA dari token user
    let wabaId = req.body.wabaId;
    let phoneNumberId = req.body.phoneNumberId;
    let phoneNumber = null;

    // Jika ID tidak dikirim dari frontend, baru kita cari (Discovery)
    if (!wabaId || !phoneNumberId) {
        try {
            const wabaResponse = await axios.get(`https://graph.facebook.com/v22.0/me`, {
                params: {
                    fields: 'id,name,whatsapp_business_accounts,businesses{id,name,whatsapp_business_accounts}',
                    access_token: accessToken
                }
            });

            let wabaAccounts = wabaResponse.data.whatsapp_business_accounts?.data;
            if (!wabaAccounts && wabaResponse.data.businesses?.data) {
                for (const biz of wabaResponse.data.businesses.data) {
                    if (biz.whatsapp_business_accounts?.data) {
                        wabaAccounts = biz.whatsapp_business_accounts.data;
                        break;
                    }
                }
            }

            if (wabaAccounts && wabaAccounts.length > 0) {
                wabaId = wabaAccounts[0].id;
            }
        } catch (error) {
            console.log("Discovery failed, but checking if we can proceed with manual IDs...");
        }
    }

    if (wabaId) {
      // 3. Ambil Phone Number ID jika belum ada, atau ambil detail nomor jika sudah ada
      const phoneResponse = await axios.get(`https://graph.facebook.com/v22.0/${wabaId}/phone_numbers`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });

      if (phoneResponse.data.data && phoneResponse.data.data.length > 0) {
        // Jika phoneNumberId sudah ada dari frontend, cari data spesifik nomor itu
        const targetPhone = phoneNumberId 
            ? phoneResponse.data.data.find(p => p.id === phoneNumberId) 
            : phoneResponse.data.data[0];
            
        if (targetPhone) {
            phoneNumberId = targetPhone.id;
            phoneNumber = targetPhone.display_phone_number;
        }
      }
    }

    if (wabaId && phoneNumberId) {
      // 4. Update data ke database (gunakan ID device jika ada)
      const updateData = {
        token: accessToken,
        wabaId,
        phoneNumberId,
        number: phoneNumber,
        status: 1 // Paksa status Connect
      };

      if (deviceId) {
        await WhatsappModule.update(updateData, { where: { id: deviceId } });
      }

      return res.json({
        success: true,
        message: "Berhasil menghubungkan WhatsApp Resmi!",
        data: { wabaId, phoneNumberId, phoneNumber, accessToken }
      });
    }

    res.status(400).json({ success: false, message: "Gagal mendapatkan detail WABA. Pastikan Anda sudah memilih nomor di popup Meta." });

  } catch (error) {
    const errorData = error.response?.data || error;
    console.error("FB Callback Error Final:", errorData);
    
    res.status(500).json({ 
      success: false, 
      message: "Terjadi kesalahan saat sinkronisasi. Silakan coba lagi.",
      error: errorData
    });
  }
};
