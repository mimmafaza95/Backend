import WhatsappModule from "../models/WhatsappModule.js";
import * as Sentry from "@sentry/node";
import WhatsappHistory from "../models/WhatsappHistory.js";
import axios from "axios";
import SocketManager from "./Socket-io.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Users from "../models/Users.js";
import WhatsappBalanceHistory from "../models/WhatsappBalanceHistory.js";
import dotenv from "dotenv";
import { Op } from "sequelize";
import FormData from "form-data";
dotenv.config();

class WhatsappClient {
  static clientList = {};

  static async resetClientList() {
    try {
      const lists = await WhatsappModule.findAll({
        where: {
          deviceType: "wiku",
        },
        raw: true,
        nest: true,
      });

      for (let i = 0; i < lists.length; i++) {
        if (
          this.clientList[lists[i].token] === undefined &&
          lists[i].status == 1
        ) {
          await WhatsappModule.update(
            {
              status: 0,
            },
            {
              where: {
                token: lists[i].token,
              },
            },
          );
        }
      }
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
    }
  }

  // Menambahkan client baru ke dalam list
  static async addClient(sessionId, client) {
    if (!this.clientList[sessionId]) {
      this.clientList[sessionId] = client;
    }
  }

  // Mengambil client berdasarkan sessionId
  static getClient(sessionId) {
    return this.clientList[sessionId] || null;
  }

  // Menghapus client dari list berdasarkan sessionId
  static async removeClient(sessionId) {
    if (this.clientList[sessionId]) {
      delete this.clientList[sessionId];
      await WhatsappModule.update(
        {
          status: 0,
        },
        { where: { token: sessionId } },
      );
    }
  }

  static getListClient() {
    return this.clientList;
  }

  // Mengirim pesan ke nomor WhatsApp
  static async sendMessage(target, sessionId, templateName = "penagihan", deviceId = null) {
    try {
      // Cari semua device yang cocok dengan token (bisa ada duplikat: admin + user)
      const allDevices = await WhatsappModule.findAll({
        where: {
          token: sessionId,
        },
        include: {
          required: false,
          model: Users,
          include: { model: CompanyInformation },
        },
        order: [['userId', 'ASC']], // userId ASC → null (admin) duluan, lalu user
      });

      // Prioritaskan device by ID jika diberikan, lalu user-owned
      let getDevice;
      if (deviceId) {
        getDevice = allDevices.find(d => d.id == deviceId) || allDevices.find(d => d.userId != null) || allDevices[0];
      } else {
        // Cek apakah token adalah untuk wiku_official (semua device share token sama)
        const wikuDevices = allDevices.filter(d => d.deviceType === 'wiku_official');
        if (wikuDevices.length > 0) {
          // Untuk wiku_official: pastikan pakai device yang punya saldo customer-specific.
          // JANGAN langsung ambil wikuDevices[0] (bakal jatuh ke company acak). Prioritas:
          // device admin (userId null) yang mewakili nomor resmi bersama.
          getDevice = wikuDevices.find(d => d.userId == null) || wikuDevices[0];
        } else {
          getDevice = allDevices.find(d => d.userId != null) || allDevices[0] || null;
        }
      }

      let responseRess = {
        success: false,
        message: "Device not found",
      };

      if (getDevice) {
        responseRess.message = "Gagal mengirim pesan";
        if (getDevice.deviceType == "wiku") {
          const options = {
            method: "POST",
            url: `${process.env.HOST_BACKEND_WHATSAPP}/send_message`,
            headers: {
              "Content-Type": "application/json",
              Authorization: sessionId,
            },
            data: {
              target: target.map((item) => {
                const mapped = {
                  number: item.number,
                  message: item.message,
                };
                if (item?.image) {
                  mapped.image = item.image;
                }
                return mapped;
              }),
            },
            timeout: 30000,
          };

          const response = await axios.request(options);
          console.log(response.data, "ini response wiku");
          responseRess.success = response.data?.success || false;
          responseRess.message = response.data?.message || "";
        }

        if (getDevice.deviceType == "fonnte") {
          for (const item of target) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            let myForm = new FormData();
            // Fonnte API does not support @c.us suffix, so we remove it
            let targetNumber = this.formatToDigits(item.number);
            let countryCode = targetNumber.substring(0, 2);
            myForm.append("target", targetNumber);
            myForm.append("countryCode", countryCode);
            myForm.append("message", item.message);
            // Fonnte: kirim gambar via field 'file' (base64 dengan prefix data URI)
            if (item?.image) {
              const imageData = item.image.startsWith("data:")
                ? item.image
                : `data:image/png;base64,${item.image}`;
              myForm.append("file", imageData);
            }
            const options = {
              method: "POST",
              url: `https://api.fonnte.com/send`,
              headers: {
                Authorization: getDevice.token,
                ...myForm.getHeaders(),
              },
              data: myForm,
              timeout: 30000,
            };
            const sendData = await axios.request(options);
            responseRess.success = sendData.data?.status || false;
            responseRess.message = sendData.data?.reason || "";
          }
        }

        if (getDevice.deviceType == "apico") {
          for (const item of target) {
            let targetNumber = this.formatToDigits(item.number);

            // Template name dari item (dikirim worker) atau fallback ke device.wabaId
            let apicoTemplateName = item.templateName;
            if (!apicoTemplateName) {
              return { success: false, message: "Template name tidak ditemukan. Silakan set template name di pengaturan billing." };
            }

            // Bangun parameters
            let parameters;
            if (item.parameters && Array.isArray(item.parameters)) {
              // Dari billing flow: parameter array langsung
              parameters = item.parameters;
            } else if (item.originalMessage && item.replacements) {
              // Dari suspend flow: parse originalMessage + replacements
              // Gunakan unique variable (varOrder) — cocok dengan cara template didaftarkan
              // oleh ApicoTemplateService.buildTemplateBody yang replace per unique variable
              const varRegex = /\[([^\]]+)\]/g;
              const varOrder = [];
              const varSeen = new Set();
              let m;
              while ((m = varRegex.exec(item.originalMessage)) !== null) {
                const key = m[1].trim().toLowerCase();
                if (!varSeen.has(key)) {
                  varSeen.add(key);
                  varOrder.push(key);
                }
              }
              parameters = varOrder.map(key => {
                let val = item.replacements[key];
                if (val === undefined && key.includes(' ')) {
                  val = item.replacements[key.replace(/\s+/g, '_')];
                }
                if (val === undefined) val = "-";
                return { type: "text", text: String(val).replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024) };
              });
            } else {
              // Fallback: kirim full message sebagai {{1}}
              const sanitized = (item.message || "").replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024);
              parameters = [{ type: "text", text: sanitized || "-" }];
            }
            // Sanitasi parameter: newline tidak diizinkan di value
            parameters = parameters.map(p => {
              const text = typeof p === 'string' ? p : (p.text || '-');
              return { type: 'text', text: text.replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024) || "-" };
            });

            const data = {
              phone_number: targetNumber,
              channel: "whatsapp",
              message_type: "template",
              template: {
                name: apicoTemplateName,
                language: { code: "id" },
                components: [{ type: "BODY", parameters }],
              },
            };
            if (getDevice.phoneNumberId) {
              data.whatsapp_phone_number_id = getDevice.phoneNumberId;
            }

            const options = {
              method: "POST",
              url: "https://chat.api.co.id/api/v1/public/messages/send",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${getDevice.token}`,
              },
              data,
              timeout: 30000,
            };

            const sendData = await axios.request(options);
            responseRess.success = sendData.data?.success || false;
            const apiMsg = sendData.data?.message || "";
            if (!responseRess.success) {
              if (apiMsg.toLowerCase().includes("template") || apiMsg.toLowerCase().includes("belum disetujui")) {
                responseRess.message = `Template "${apicoTemplateName}" tidak ditemukan atau belum disetujui.`;
              } else if (apiMsg.toLowerCase().includes("parameter")) {
                responseRess.message = `Jumlah parameter tidak sesuai dengan template "${apicoTemplateName}".`;
              } else {
                responseRess.message = apiMsg || "Gagal mengirim pesan via Api.co.id";
              }
            } else {
              responseRess.message = apiMsg;
            }
          }
        }

        if (getDevice.deviceType == "official") {
          const companyInfo = getDevice.user?.company_information;
          const HARGA_PER_PESAN = 400;

          for (const item of target) {
            // Check Saldo ONLY for admin official (user-owned official device pakai API key sendiri, gratis)
            const isUserOwnedOfficial = getDevice.token !== process.env.ACCESS_TOKEN_WA && getDevice.userId != null;
            if (
              !isUserOwnedOfficial &&
              getDevice.token !== process.env.ACCESS_TOKEN_WA &&
              companyInfo &&
              parseFloat(companyInfo.wa_balance) < HARGA_PER_PESAN
            ) {
              return {
                success: false,
                message: `Saldo WhatsApp tidak mencukupi. Sisa saldo: Rp ${companyInfo.wa_balance}. Harga per pesan: Rp ${HARGA_PER_PESAN}. Silakan Top-Up.`,
              };
            }

            let messageData;
            const messageBody = item.message;
            console.log(messageBody, "ini messageBody");

            const effectiveTemplate = item.templateName;
            if (effectiveTemplate) {
              const templateName = typeof effectiveTemplate === "string"
                ? effectiveTemplate
                : (effectiveTemplate.name || "voucher_pembelian");

              // hello_world = template bawaan Meta: bahasa en_US, tanpa komponen/variabel.
              // Hanya untuk test kirim pesan (item.isTest) agar alur billing/notifikasi tidak terpengaruh.
              const isHelloWorld = item.isTest === true && templateName === "hello_world";
              let components;
              if (!isHelloWorld) {
                if (item.parameters && Array.isArray(item.parameters)) {
                  components = [{
                    type: "body",
                    parameters: item.parameters.map(p => ({
                      type: "text",
                      text: String(p ?? "-").replace(/[\n\r\t]+/g, " ").trim().slice(0, 1024) || "-"
                    }))
                  }];
                } else if (item.originalMessage && item.replacements) {
                  // Bangun parameter sesuai urutan variabel [key] di template Meta
                  const varRegex = /\[([^\]]+)\]/g;
                  const varOrder = [];
                  const varSeen = new Set();
                  let m;
                  while ((m = varRegex.exec(item.originalMessage)) !== null) {
                    const key = m[1].trim().toLowerCase();
                    if (!varSeen.has(key)) {
                      varSeen.add(key);
                      varOrder.push(key);
                    }
                  }
                  components = [{
                    type: "body",
                    parameters: varOrder.map((key) => {
                      let val = item.replacements[key];
                      if (val === undefined) val = "-";
                      return {
                        type: "text",
                        text: String(val).replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024) || "-",
                      };
                    }),
                  }];
                } else if (messageBody) {
                  // Fallback: kirim body pesan sebagai 1 parameter template
                  components = [{
                    type: "body",
                    parameters: [{
                      type: "text",
                      text: messageBody.replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024) || "-"
                    }]
                  }];
                }
              }

              messageData = {
                type: "template",
                template: {
                  name: templateName,
                  language: { code: isHelloWorld ? "en_US" : "id" },
                  ...(components ? { components } : {}),
                },
              };
            } else {
              // Normalize nomor tujuan duluan (butuh untuk 24h window check)
              const toNumberForCheck = item.number.startsWith("0")
                ? "62" + item.number.slice(1).replace(/\D/g, "")
                : item.number.replace(/\D/g, "");

              // Cek 24h window: apakah ada chat masuk dari nomor ini dalam 24 jam terakhir?
              const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
              const recentIncoming = await WhatsappHistory.findOne({
                where: {
                  isIncoming: true,
                  from: toNumberForCheck,
                  createdAt: { [Op.gte]: twentyFourHoursAgo },
                },
              });

              const isVoucherMessage = messageBody.includes("Terima kasih telah membeli voucher") || messageBody.includes("ID Pesanan:");

              if (recentIncoming) {
                // Dalam 24 jam → kirim teks biasa (lebih murah, tanpa template)
                console.log(`[OFFICIAL] 24h window open for ${toNumberForCheck}, sending as text`);
                messageData = {
                  type: "text",
                  text: { body: messageBody },
                };
              } else if (isVoucherMessage) {
                // Di luar 24h + voucher message: parse into voucher_pembelian template
                const lines = messageBody.split("\n").filter(l => l.trim());
                const params = [];
                params.push({ type: "text", text: lines[0]?.replace(/^Halo\s*/i, "").replace(/,$/, "").slice(0, 100) || "-" });
                let invoiceId = "-", harga = "-", tanggal = "-", voucherName = "-", usernameLine = "", passwordLine = "";
                for (const line of lines) {
                  const l = line.trim();
                  if (l.startsWith("ID Pesanan:")) invoiceId = l.replace("ID Pesanan:", "").trim().slice(0, 50);
                  else if (l.startsWith("Harga:")) harga = l.replace("Harga:", "").trim().slice(0, 50);
                  else if (l.startsWith("Tanggal") || l.startsWith("Tanggal :")) tanggal = l.replace(/^Tanggal\s*:\s*/, "").trim().slice(0, 50);
                  else if (l.startsWith("Voucher:")) voucherName = l.replace("Voucher:", "").trim().slice(0, 50);
                  else if (l.startsWith("Kode Voucher") || l.startsWith("Username")) usernameLine = l.trim().slice(0, 100);
                  else if (l.startsWith("Password")) passwordLine = l.trim().slice(0, 100);
                }
                params.push({ type: "text", text: invoiceId });
                params.push({ type: "text", text: harga });
                params.push({ type: "text", text: tanggal });
                params.push({ type: "text", text: voucherName });

                const hasPassword = !!passwordLine;
                params.push({ type: "text", text: usernameLine || "-" });
                if (hasPassword) {
                  params.push({ type: "text", text: passwordLine });
                }
                const tplName = hasPassword ? "voucher_pembelian_v2" : "voucher_pembelian";

                messageData = {
                  type: "template",
                  template: {
                    name: tplName,
                    language: { code: "id" },
                    components: [{ type: "body", parameters: params }],
                  },
                };
              } else {
                // Di luar 24h + pesan generic: pakai template test_wiku_vendor
                const genericTemplateName = getDevice?.id === 1051 ? "reply_message" : "test_wiku_vendor";
                console.log(`[OFFICIAL] No recent chat from ${toNumberForCheck}, sending via template ${genericTemplateName}`);
                const sanitizedBody = messageBody.replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024) || "-";
                messageData = {
                  type: "template",
                  template: {
                    name: genericTemplateName,
                    language: { code: "id" },
                    components: [{
                      type: "body",
                      parameters: [{ type: "text", text: sanitizedBody }],
                    }],
                  },
                };
              }
              console.log(JSON.stringify(messageData), "ini messageData official");
            }

            const toNumber = item.number.startsWith("0")
              ? "62" + item.number.slice(1).replace(/\D/g, "")
              : item.number.replace(/\D/g, "");
            if (toNumber.length < 9) {
              console.log(`[OFFICIAL] Skip nomor tidak valid: ${item.number} -> ${toNumber}`);
              responseRess.success = false;
              responseRess.message = `Nomor tujuan tidak valid: ${item.number}`;
              continue;
            }

            const options = {
              method: "POST",
              url: `https://graph.facebook.com/v22.0/${getDevice.phoneNumberId}/messages`,
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${getDevice.token}`,
              },
              data: {
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to: toNumber,
                ...messageData,
              },
              timeout: 30000,
            };

            try {
              const response = await axios.request(options);
              console.log(response.data, "ini response");
              if (response.data?.messages) {
                responseRess.success = true;
                responseRess.message = "Message sent successfully";

                // Potong Saldo & Catat History (Skip if Admin Official or user-owned official)
                if (
                  !isUserOwnedOfficial &&
                  getDevice.token !== process.env.ACCESS_TOKEN_WA &&
                  companyInfo
                ) {
                  const currentBalance = parseFloat(companyInfo.wa_balance);
                  companyInfo.wa_balance = currentBalance - HARGA_PER_PESAN;
                  await companyInfo.save();

                  await WhatsappBalanceHistory.create({
                    company_information_id: companyInfo.id,
                    amount: HARGA_PER_PESAN,
                    type: "debit",
                    description: `Kirim pesan ke ${item.number}`,
                  });
                }

                // Save outgoing message to history (Only if device has an ID)
                if (getDevice.id) {
                  const savedMessage = await WhatsappHistory.create({
                    whatsapp_module_id: getDevice.id,
                    from: getDevice.number,
                    to: toNumber,
                    message:
                      item.message ||
                      `[Template: ${item.templateName?.name || item.templateName || "Sistem"}]`,
                    messageId: response.data.messages[0].id,
                    type: item.templateName ? "template" : "text",
                    isIncoming: false,
                    status: "sent",
                    rawResponse: JSON.stringify(response.data),
                  });

                  // Emit socket event
                  const vendorCode =
                    getDevice?.user?.company_information?.vendorCode;
                  const eventName = vendorCode
                    ? `whatsapp:new-message:${vendorCode}`
                    : "whatsapp:new-message";
                  SocketManager.emit(eventName, savedMessage);
                }
              } else {
                responseRess.success = false;
                responseRess.message =
                  response.data?.error?.message || "Failed to send message";
              }
            } catch (err) {
              const metaErr = err.response?.data?.error?.message || err.message;
              console.log(`[OFFICIAL] Skip ${item.number}:`, metaErr);
              responseRess.success = false;
              responseRess.message = metaErr;
              continue;
            }
          }
        }

        if (getDevice.deviceType == "general") {
          if (!getDevice.apiUrl) {
            return { success: false, message: "API URL belum dikonfigurasi pada device ini." };
          }

          let headers = { "Content-Type": "application/json" };
          if (getDevice.apiHeaders) {
            try {
              const parsedHeaders = JSON.parse(getDevice.apiHeaders);
              headers = { ...headers, ...parsedHeaders };
            } catch (e) {
              return { success: false, message: "Format Headers API tidak valid (harus JSON)." };
            }
          }

          for (const key in headers) {
            headers[key] = String(headers[key])
              .replace(/\[token\]/g, getDevice.token || "")
              .replace(/\[device_id\]/g, String(getDevice.id || ""));
          }

          for (const item of target) {
            let payload;
            if (getDevice.apiPayloadTemplate) {
              try {
                const parametersJson = item.parameters && Array.isArray(item.parameters) && item.parameters.length > 0
                  ? JSON.stringify(item.parameters)
                  : "[]";

                const templateStr = getDevice.apiPayloadTemplate
                  .replace(/\[number\]/g, item.number || "")
                  .replace(/\[message\]/g, (item.message || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t"))
                  .replace(/\[template_name\]/g, item.templateName || "")
                  .replace(/"?\[parameters_json\]"?/g, parametersJson)
                  .replace(/\[token\]/g, getDevice.token || "")
                  .replace(/\[device_id\]/g, String(getDevice.id || ""));
                payload = JSON.parse(templateStr);
              } catch (e) {
                return { success: false, message: `Format Payload Template tidak valid: ${e.message}` };
              }
            } else {
              payload = { number: item.number, message: item.message };
            }

            const options = {
              method: getDevice.apiMethod || "POST",
              url: getDevice.apiUrl,
              headers,
              data: payload,
              timeout: 30000,
            };

            const sendData = await axios.request(options);
            const isSuccess = sendData.status >= 200 && sendData.status < 300;
            responseRess.success = isSuccess;
            responseRess.message = isSuccess
              ? "Pesan berhasil dikirim via General API"
              : (sendData.data?.message || `Gagal mengirim: HTTP ${sendData.status}`);
          }
        }

        if (getDevice.deviceType == "wiku_official") {
          console.log("[WIKU_OFFICIAL] Device ditemukan, memulai pengiriman...");
          const companyInfo = getDevice.user?.company_information;
          console.log("[WIKU_OFFICIAL] companyInfo:", companyInfo ? "id=" + companyInfo.id + ", balance=" + companyInfo.wa_balance : "NULL");
          const HARGA_UTILITY_AUTH = 420;  // untung ~Rp50/pesan
          const HARGA_MARKETING = 636;     // untung ~Rp50/pesan

          // Nomor resmi bersama (yang dipakai kirim via Meta). `from` di history
          // harus nomor telepon asli (mis. 085177833891), bukan phone_number_id,
          // agar bisa tampil di dashboard admin yang mencocokkan nomor.
          let senderNumber = getDevice.number;
          if (process.env.PHONE_NUMBER_ID) {
            const sharedDevice = await WhatsappModule.findOne({
              where: { phoneNumberId: process.env.PHONE_NUMBER_ID },
              attributes: ["id", "number"],
            });
            if (sharedDevice?.number) senderNumber = sharedDevice.number;
          }

          for (const item of target) {
            // Konfirmasi pembelian voucher adalah pesan transaksional
            // (utility), bukan marketing — kata "voucher" di dalamnya tidak
            // boleh menaikkan tarif.
            const isVoucherPurchaseMsg =
              (item.message || "").includes("Terima kasih telah membeli voucher") ||
              (item.message || "").includes("ID Pesanan:");
            const isMarketing =
              !isVoucherPurchaseMsg &&
              /\b(promo|diskon|sale|penawaran|spesial|gratis|limited|buruan|claim|voucher|cashback)\b/i.test(item.message);
            const HARGA_PER_PESAN = isMarketing ? HARGA_MARKETING : HARGA_UTILITY_AUTH;
            const messageBody = item.message || "";

            // Cek saldo cukup
            const currentBalance = parseFloat(companyInfo?.wa_balance || 0);
            if (companyInfo && currentBalance < HARGA_PER_PESAN) {
              console.log(`[WIKU_OFFICIAL] Saldo tidak cukup: Rp ${currentBalance} < Rp ${HARGA_PER_PESAN}`);
              responseRess.success = false;
              responseRess.message = `Saldo tidak cukup. Dibutuhkan Rp ${HARGA_PER_PESAN}, saldo saat ini Rp ${currentBalance}`;
              continue;
            }

            // Normalize nomor tujuan
            const toNumber = item.number.startsWith("0")
              ? "62" + item.number.slice(1).replace(/\D/g, "")
              : item.number.replace(/\D/g, "");

            // Skip nomor yang jelas tidak valid (mis. 081, 08, 808) agar tidak
            // menghentikan seluruh broadcast saat Meta menolak.
            if (toNumber.length < 9) {
              console.log(`[WIKU_OFFICIAL] Skip nomor tidak valid: ${item.number} -> ${toNumber}`);
              responseRess.success = false;
              responseRess.message = `Nomor tujuan tidak valid: ${item.number}`;
              continue;
            }

            // Cek apakah dalam 24 jam ada chat masuk dari nomor ini (semua device)
            const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
            const recentIncoming = await WhatsappHistory.findOne({
              where: {
                isIncoming: true,
                from: toNumber,
                createdAt: { [Op.gte]: twentyFourHoursAgo },
              },
            });

            let messageData;
            let messageType;
            if (recentIncoming) {
              // Dalam 24 jam → bisa kirim text biasa, lebih murah
              console.log(`[WIKU_OFFICIAL] 24h window open for ${toNumber}, sending as text`);
              messageData = {
                type: "text",
                text: { body: messageBody },
              };
              messageType = "text";
            } else {
              // Di luar 24 jam → harus pakai template
              console.log(`[WIKU_OFFICIAL] No recent chat from ${toNumber}, sending via template`);

              let templateUsedName = item.templateName || templateName;
              let parameters;

              if (isVoucherPurchaseMsg) {
                // Pesan konfirmasi pembelian voucher → template
                // voucher_pembelian(_v2) dengan jumlah parameter yang pas.
                // Handling ini sama dengan branch "official"; tanpa ini Meta
                // menolak karena template "penagihan" butuh 15 parameter.
                const lines = messageBody.split("\n").filter((l) => l.trim());
                const params = [];
                params.push({ type: "text", text: lines[0]?.replace(/^Halo\s*/i, "").replace(/,$/, "").slice(0, 100) || "-" });
                let invoiceId = "-", harga = "-", tanggal = "-", voucherName = "-", usernameLine = "", passwordLine = "";
                for (const line of lines) {
                  const l = line.trim();
                  if (l.startsWith("ID Pesanan:")) invoiceId = l.replace("ID Pesanan:", "").trim().slice(0, 50);
                  else if (l.startsWith("Harga:")) harga = l.replace("Harga:", "").trim().slice(0, 50);
                  else if (l.startsWith("Tanggal")) tanggal = l.replace(/^Tanggal\s*:\s*/, "").trim().slice(0, 50);
                  else if (l.startsWith("Voucher:")) voucherName = l.replace("Voucher:", "").trim().slice(0, 50);
                  else if (l.startsWith("Kode Voucher") || l.startsWith("Username")) usernameLine = l.trim().slice(0, 100);
                  else if (l.startsWith("Password")) passwordLine = l.trim().slice(0, 100);
                }
                params.push({ type: "text", text: invoiceId });
                params.push({ type: "text", text: harga });
                params.push({ type: "text", text: tanggal });
                params.push({ type: "text", text: voucherName });
                const hasPassword = !!passwordLine;
                params.push({ type: "text", text: usernameLine || "-" });
                if (hasPassword) {
                  params.push({ type: "text", text: passwordLine });
                }
                templateUsedName = hasPassword ? "voucher_pembelian_v2" : "voucher_pembelian";
                parameters = params;
              } else if (item.originalMessage && item.replacements) {
                const varRegex = /\[([^\]]+)\]/g;
                const varOrder = [];
                const varSeen = new Set();
                let m;
                while ((m = varRegex.exec(item.originalMessage)) !== null) {
                  const key = m[1].trim().toLowerCase();
                  if (!varSeen.has(key)) {
                    varSeen.add(key);
                    varOrder.push(key);
                  }
                }
                parameters = varOrder.map((key) => {
                  let val = item.replacements[key];
                  if (val === undefined) val = "-";
                  return {
                    type: "text",
                    text: String(val).replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024) || "-",
                  };
                });
              } else {
                const sanitizedBody = messageBody.replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024) || "-";
                parameters = [{ type: "text", text: sanitizedBody }];
              }

              // Hanya untuk test kirim pesan (item.isTest) agar alur billing/notifikasi tidak terpengaruh.
              const isHelloWorldTpl = item.isTest === true && templateUsedName === "hello_world";
              messageData = {
                type: "template",
                template: {
                  name: templateUsedName,
                  language: { code: isHelloWorldTpl ? "en_US" : "id" },
                  ...(isHelloWorldTpl ? {} : {
                    components: [{
                      type: "body",
                      parameters,
                    }],
                  }),
                },
              };
              messageType = "template";
            }

            const options = {
              method: "POST",
              url: `https://graph.facebook.com/v22.0/${process.env.PHONE_NUMBER_ID}/messages`,
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${process.env.ACCESS_TOKEN_WA}`,
              },
              data: {
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to: toNumber,
                ...messageData,
              },
              timeout: 30000,
            };

            try {
              const response = await axios.request(options);
              if (response.data?.messages) {
                responseRess.success = true;
                responseRess.message = "Message sent successfully";

                if (companyInfo) {
                  const currentBalance = parseFloat(companyInfo.wa_balance || 0);
                  companyInfo.wa_balance = currentBalance - HARGA_PER_PESAN;
                  await companyInfo.save();
                  console.log(`[WIKU_OFFICIAL] Saldo terpotong: Rp ${HARGA_PER_PESAN}. Sisa: Rp ${companyInfo.wa_balance}`);

                  await WhatsappBalanceHistory.create({
                    company_information_id: companyInfo.id,
                    amount: HARGA_PER_PESAN,
                    type: "debit",
                    description: `Kirim pesan ${isMarketing ? 'marketing' : 'utility/auth'} ke ${item.number}`,
                  });
                } else {
                  console.log("[WIKU_OFFICIAL] companyInfo null, skip deduct saldo");
                }

                if (getDevice.id) {
                  const savedMessage = await WhatsappHistory.create({
                    whatsapp_module_id: getDevice.id,
                    from: senderNumber,
                    to: item.number.startsWith("0")
                      ? "62" + item.number.slice(1).replace(/\D/g, "")
                      : item.number.replace(/\D/g, ""),
                    message: messageBody,
                    messageId: response.data.messages[0].id,
                    type: "template",
                    isIncoming: false,
                    status: "sent",
                    rawResponse: JSON.stringify(response.data),
                  });

                  const vendorCode = getDevice?.user?.company_information?.vendorCode;
                  const eventName = vendorCode
                    ? `whatsapp:new-message:${vendorCode}`
                    : "whatsapp:new-message";
                  SocketManager.emit(eventName, savedMessage);
                }
              } else {
                console.log("[WIKU_OFFICIAL] Gagal kirim:", response.data?.error?.message);
                responseRess.success = false;
                responseRess.message = response.data?.error?.message || "Failed to send message";
              }
            } catch (err) {
              const metaErr = err.response?.data?.error?.message || err.message;
              console.log(`[WIKU_OFFICIAL] Skip ${item.number}:`, metaErr);
              responseRess.success = false;
              responseRess.message = metaErr;
              continue;
            }
          }
        }
      }

      return responseRess;
    } catch (error) {
      // Log atau tangani error
      const errorMsg = error.response?.data?.error?.message || error.message;
      console.log("Gagal mengirim pesan:", errorMsg);
      if (error.response?.data) {
        console.log("Response Detail:", JSON.stringify(error.response.data));
      }
      return { success: false, message: errorMsg };
    }
  }

  // Khusus pesan Admin Official tanpa validasi saldo
  static async sendDirectOfficialAdminMessage(target) {
    try {
      const token = process.env.ACCESS_TOKEN_WA;
      const phoneId = process.env.PHONE_NUMBER_ID;

      const getDevice = await WhatsappModule.findOne({
        where: {
          token: token,
          userId: null,
        },
      });

      let responseRess = {
        success: false,
        message: "Kredensial tidak ditemukan",
      };
      if (!token || !phoneId) return responseRess;

      for (const item of target) {
        let messageData;

        // META LIMITATION: Template parameters CANNOT contain newlines in any form.
        // Newlines must be placed in the template body itself (defined in Meta Business Manager).
        const sanitizeForMeta = (text) => {
          if (!text) return "";
          let clean = text.replace(/[\n\r\t]+/g, " ");
          clean = clean.replace(/\s{2,}/g, " ");
          return clean.trim().slice(0, 1024);
        };

        if (item.templateName) {
          if (typeof item.templateName === "string") {
            // Jika template berupa string (nama template)
            messageData = {
              type: "template",
              template: {
                name: item.templateName,
                language: { code: "id" },
                components: [
                  {
                    type: "body",
                    parameters: [
                      { type: "text", text: sanitizeForMeta(item.message) },
                    ],
                  },
                ],
              },
            };
          } else {
            // Jika template berupa object
            messageData = {
              type: "template",
              template: {
                name: item.templateName.name,
                language: item.templateName.language || { code: "id" },
                components: item.templateName.components || [],
              },
            };
          }
        } else {
          // Template default
          messageData = {
            type: "template",
            template: {
              name: process.env.WA_OFFICIAL_TEMPLATE_NAME || "penagihan",
              language: { code: "id" },
              components: [
                {
                  type: "body",
                  parameters: [
                    { type: "text", text: sanitizeForMeta(item.message) },
                  ],
                },
              ],
            },
          };
        }
        const options = {
          method: "POST",
          url: `https://graph.facebook.com/v22.0/${phoneId}/messages`,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          data: {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: item.number.startsWith("0")
              ? "62" + item.number.slice(1).replace(/\D/g, "")
              : item.number.replace(/\D/g, ""),
            ...messageData,
          },
          timeout: 30000,
        };

        const response = await axios.request(options);
        console.log(response.data, "ini response");
        if (response.data?.messages) {
          responseRess.success = true;
          responseRess.message = "Message sent successfully";

          // Tetap catat history jika ada deviceId
          if (getDevice?.id) {
            const savedMessage = await WhatsappHistory.create({
              whatsapp_module_id: getDevice.id,
              from: "OFFICIAL",
              to: item.number.startsWith("0")
                ? "62" + item.number.slice(1).replace(/\D/g, "")
                : item.number.replace(/\D/g, ""),
              message:
                item.message ||
                `[Template: ${item.templateName?.name || item.templateName || "Sistem"}]`,
              messageId: response.data.messages[0].id,
              type: item.templateName ? "template" : "text",
              isIncoming: false,
              status: "sent",
              rawResponse: JSON.stringify(response.data),
            });
            SocketManager.emit("whatsapp:new-message", savedMessage);
          }
        }
      }

      return responseRess;
    } catch (error) {
      const errorMsg =
        error.response?.data?.error?.message || error.message || String(error);
      console.error("Gagal mengirim pesan (Admin):", errorMsg);
      if (error.response?.data) {
        console.error(
          "Response Detail (Admin):",
          JSON.stringify(error.response.data),
        );
      } else {
        console.error("Full Error (Admin):", error.stack || error);
      }
      return { success: false, message: errorMsg };
    }
  }

  // Mengonversi nomor lokal ke format internasional dengan awalan 62
  static convertToInternationalFormat(number) {
    if (String(number).startsWith("0")) {
      return "62" + String(number).slice(1) + "@c.us"; // Format untuk whatsapp-web.js
    }
    return String(number) + "@c.us";
  }

  // Mengonversi nomor ke format angka saja (internasional)
  static formatToDigits(number) {
    let cleaned = String(number).replace(/\D/g, "");
    if (cleaned.startsWith("62")) return cleaned;
    if (cleaned.startsWith("0")) return "62" + cleaned.slice(1);
    if (cleaned.length < 10) return cleaned; // defensive
    return "62" + cleaned;
  }

  /**
   * Jumlah maksimum baris (parameter) dalam template universal.
   * Template Meta akan didaftarkan dengan body {{1}}\n{{2}}\n...\n{{MAX_LINES}}
   */
  static MAX_TEMPLATE_LINES = 15;

  /**
   * Register 3 Universal Multi-Line Templates on Meta (WABA)
   * Template names: tagihan_{vendorCode}, jatuh_tempo_{vendorCode}, isolir_{vendorCode}
   * Each has 15 body parameters — one per line.
   *
   * @param {number} deviceId - WhatsappModule ID for the official device
   * @returns {Object} { success, results, errors }
   */
  static async registerUniversalTemplates(deviceId) {
    try {
      const getDevice = await WhatsappModule.findOne({
        where: {
          id: deviceId,
          deviceType: "official",
        },
      });

      if (!getDevice || !getDevice.wabaId) {
        return {
          success: false,
          message: "Device official tidak ditemukan atau WABA ID kosong",
        };
      }

      const getCompany = await CompanyInformation.findOne({
        where: { userId: getDevice.userId },
      });

      if (!getCompany) {
        return {
          success: false,
          message: "Company information tidak ditemukan",
        };
      }

      const sanitizedCode = getCompany.vendorCode
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "_");

      // Build body with 15 parameters, each on its own line
      const bodyLines = [];
      for (let i = 1; i <= this.MAX_TEMPLATE_LINES; i++) {
        bodyLines.push(`{{${i}}}`);
      }
      const metaBody = bodyLines.join("\n");

      const templateTypes = [
        { name: `tagihan_${sanitizedCode}`, category: "UTILITY" },
        { name: `jatuh_tempo_${sanitizedCode}`, category: "UTILITY" },
        { name: `isolir_${sanitizedCode}`, category: "UTILITY" },
        { name: `penagihan_${sanitizedCode}`, category: "UTILITY" },
        // Juga daftarkan nama 'penagihan' (tanpa suffix) untuk kompatibilitas
        { name: "penagihan", category: "UTILITY" },
        { name: "pendaftaran", category: "UTILITY" },
      ];

      const results = [];
      const errors = [];

      for (const tpl of templateTypes) {
        try {
          const options = {
            method: "POST",
            url: `https://graph.facebook.com/v22.0/${getDevice.wabaId}/message_templates`,
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${getDevice.token}`,
            },
            data: {
              name: tpl.name,
              category: tpl.category,
              language: "id",
              components: [
                {
                  type: "BODY",
                  text: metaBody,
                  example: {
                    body_text: [
                      bodyLines.map((_, i) => `contoh baris ${i + 1}`),
                    ],
                  },
                },
              ],
            },
          };

          console.log(`[Template] Registering: ${tpl.name}`);
          const response = await axios.request(options);
          console.log(response.response)
          results.push({ name: tpl.name, success: true, data: response.data });
        } catch (error) {
          console.log(error.response,'ini error')
          const errData = error.response?.data?.error;
          // error_subcode 2388024 = template already exists — treat as success
          if (errData?.error_subcode === 2388024) {
            results.push({
              name: tpl.name,
              success: true,
              message: "Template sudah ada",
            });
          } else {
            const msg = errData?.message || error.message;
            const details = errData?.error_data?.details || "";
            errors.push({ name: tpl.name, message: msg, details });
            console.error(`[Template] Failed ${tpl.name}:`, msg, details);
          }
        }
      }

      return {
        success: errors.length === 0,
        results,
        errors,
        message:
          errors.length === 0
            ? "Semua template berhasil didaftarkan ke Meta"
            : `${errors.length} template gagal: ${errors.map((e) => `${e.name}: ${e.message}`).join("; ")}`,
      };
    } catch (error) {
      console.error("[Template] registerUniversalTemplates error:", error);
      return { success: false, message: error.message };
    }
  }

  /**
   * Build multi-line components for sending a template message.
   * Splits a message string by newlines and maps each line to a parameter.
   *
   * @param {string} message - The full message text (with \n newlines)
   * @returns {Array} components array ready for Meta template API
   */
  static buildMultiLineComponents(message) {
    const lines = (message || "").split("\n");
    const parameters = [];

    for (let i = 0; i < this.MAX_TEMPLATE_LINES; i++) {
      let lineText = (lines[i] || "").trim();
      // If we have more lines than MAX, merge the extras into the last slot
      if (
        i === this.MAX_TEMPLATE_LINES - 1 &&
        lines.length > this.MAX_TEMPLATE_LINES
      ) {
        lineText = lines
          .slice(i)
          .map((l) => l.trim())
          .join(" ");
      }
      // Meta rejects empty parameters — use a zero-width space for blank lines
      if (!lineText) lineText = "\u200B";
      // Sanitize: no tabs, max 4 spaces
      lineText = lineText.replace(/\t/g, " ").replace(/ {5,}/g, "    ");
      parameters.push({ type: "text", text: lineText.slice(0, 1024) });
    }

    return [
      {
        type: "body",
        parameters,
      },
    ];
  }
}

export default WhatsappClient;
