import WhatsappModule from "../../models/WhatsappModule.js";
import * as Sentry from "@sentry/node";
import WhatsappHistory from "../../models/WhatsappHistory.js";
import SocketManager from "../../helper/Socket-io.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Users from "../../models/Users.js";
import { Op } from "sequelize";

export const verifyWebhook = async (req, res) => {
  console.log("Incoming Webhook Verification Request:", req.query);
  const verify_token = process.env.WA_WEBHOOK_VERIFY_TOKEN || "wiku_webhook_token";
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

// Nomor resmi (wiku_official) dipakai bersama oleh banyak company. Balasan masuk
// tidak bisa diarahkan langsung ke device yang benar lewat phoneNumberId, jadi
// kita rute berdasarkan pesan keluar terakhir ke nomor pengirim.
const resolveWikuOfficialIncomingDevice = async (from) => {
  const target = normalizeNumber(from);
  if (!target) return null;

  const variants = [target, "0" + target.slice(2), "+" + target];

  const lastOutgoing = await WhatsappHistory.findOne({
    where: {
      isIncoming: false,
      to: { [Op.in]: variants },
    },
    include: {
      model: WhatsappModule,
      where: { deviceType: "wiku_official" },
      required: true,
      include: { model: Users, include: { model: CompanyInformation } },
    },
    order: [["createdAt", "DESC"]],
  });

  if (lastOutgoing?.whatsapp_module) {
    return lastOutgoing.whatsapp_module;
  }

  // Tidak ada riwayat keluar (kontak baru): arahkan ke inbox admin agar tidak
  // menumpuk di device company tertentu.
  return WhatsappModule.findOne({
    where: { deviceType: "official", userId: null },
    include: { model: Users, include: { model: CompanyInformation } },
  });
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

        // Find device in our DB
        let getDevice = await WhatsappModule.findOne({
          where: { phoneNumberId: phoneNumberId },
          include: {
            model: Users,
            include: { model: CompanyInformation }
          }
        });

        // Nomor resmi bersama (wiku_official): arahkan balasan ke company yang
        // terakhir mengirim pesan ke customer ini, bukan selalu device pertama.
        let wikuOfficialDevice = null;
        if (phoneNumberId === process.env.PHONE_NUMBER_ID) {
          wikuOfficialDevice = await resolveWikuOfficialIncomingDevice(from);
        }

        // Save to wiku_official device if exists
        const targetDevice = wikuOfficialDevice || getDevice;
        if (targetDevice) {
            // Save incoming message to history
            const savedMessage = await WhatsappHistory.create({
                whatsapp_module_id: targetDevice.id,
                from: from,
                to: displayPhoneNumber || targetDevice.number,
                message: textContent || '[Media]',
                messageId: message.id,
                type: msgType,
                isIncoming: true,
                status: 'read',
                rawResponse: JSON.stringify({ mediaUrl, mimeType, messageType: msgType })
            });

            // Emit socket event for real-time dashboard
            const vendorCode = targetDevice?.user?.company_information?.vendorCode;
            const eventName = vendorCode ? `whatsapp:new-message:${vendorCode}` : "whatsapp:new-message";
            SocketManager.emit(eventName, savedMessage);

            // Also emit to admin official dashboard when routed to wiku_official device
            if (targetDevice?.deviceType === 'wiku_official') {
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
