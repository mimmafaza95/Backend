import WhatsappModule from "../models/WhatsappModule.js";
import * as Sentry from "@sentry/node";
import WhatsappHistory from "../models/WhatsappHistory.js";
import axios from "axios";
import SocketManager from "./Socket-io.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Users from "../models/Users.js";
import WhatsappBalanceHistory from "../models/WhatsappBalanceHistory.js";
import dotenv from "dotenv";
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
  static async sendMessage(target, sessionId) {
    try {
      const getDevice = await WhatsappModule.findOne({
        where: {
          token: sessionId,
        },
        include: {
          model: Users,
          include: { model: CompanyInformation }
        }
      });

      let responseRess = {
        success: false,
        message: "Device not found",
      };

      if (getDevice) {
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
                // Forward image jika ada
                if (item.image) {
                  mapped.image = item.image;
                }
                return mapped;
              }),
            },
          };

          const response = await axios.request(options);
          responseRess.success = response.data?.success || false;
          responseRess.message = response.data?.message || "";
        }

        if (getDevice.deviceType == "fonnte") {
          for (const item of target) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
            let myForm = new FormData();
            myForm.append(
              "target",
              this.convertToInternationalFormat(item.number),
            );
            myForm.append("message", item.message);
            // Fonnte: kirim gambar via field 'file' (base64 dengan prefix data URI)
            if (item.image) {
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
              },
              data: myForm,
            };
            const sendData = await axios.request(options);

            responseRess.success = sendData.data?.status || false;
            responseRess.message = sendData.data?.reason || "";
          }
        }

        if (getDevice.deviceType == "official") {
          const companyInfo = getDevice.user?.company_information;
          const HARGA_PER_PESAN = 400;

          for (const item of target) {
            // Check Saldo ONLY for non-admin official
            if (getDevice.token !== process.env.ACCESS_TOKEN_WA && companyInfo && parseFloat(companyInfo.wa_balance) < HARGA_PER_PESAN) {
              return { success: false, message: `Saldo WhatsApp tidak mencukupi. Sisa saldo: Rp ${companyInfo.wa_balance}. Harga per pesan: Rp ${HARGA_PER_PESAN}. Silakan Top-Up.` };
            }

            let messageData;
            
            // 1. Cek riwayat kirim
            let hasHistory = false;
            if (getDevice.id) {
              const checkHistory = await WhatsappHistory.findOne({
                where: { to: item.number.startsWith("0") ? "62" + item.number.slice(1).replace(/\D/g, "") : item.number.replace(/\D/g, "") }
              });
              if (checkHistory) hasHistory = true;
            }

            if (hasHistory) {
              // 2. Jika ada riwayat, kirim pesan teks biasa
              messageData = {
                type: "text",
                text: { body: item.message, preview_url: true }
              };
            } else {
              // 3. Jika pesan pertama, gunakan template
              if (item.template) {
                if (typeof item.template === 'string') {
                  // Jika template dikirim sebagai Nama (string)
                  messageData = {
                    type: "template",
                    template: {
                      name: item.template,
                      language: { code: "id" },
                      components: [
                        {
                          type: "body",
                          parameters: [{ type: "text", text: item.message.replace(/[\n\r\t]/g, " ").replace(/\s{2,}/g, " ").trim() }]
                        }
                      ]
                    }
                  };
                } else {
                  // Jika template dikirim sebagai Object lengkap
                  messageData = {
                    type: "template",
                    template: {
                      name: item.template.name,
                      language: item.template.language || { code: "id" },
                      components: item.template.components || []
                    }
                  };
                }
              } else {
                // Template default jika tidak ada input template
                messageData = {
                  type: "template",
                  template: {
                    name: process.env.WA_OFFICIAL_TEMPLATE_NAME || "penagihan",
                    language: { code: "id" },
                    components: [
                      {
                        type: "body",
                        parameters: [{ type: "text", text: item.message.replace(/[\n\r\t]/g, " ").replace(/\s{2,}/g, " ").trim() }]
                      }
                    ]
                  }
                };
              }
            }

            const options = {
              method: "POST",
              url: `https://graph.facebook.com/v20.0/${getDevice.phoneNumberId}/messages`,
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${getDevice.token}`,
              },
              data: {
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to: item.number.startsWith("0") 
                  ? "62" + item.number.slice(1).replace(/\D/g, "")
                  : item.number.replace(/\D/g, ""),
                ...messageData
              },
            };

            const response = await axios.request(options);
            if (response.data?.messages) {
              responseRess.success = true;
              responseRess.message = "Message sent successfully";

              // Potong Saldo & Catat History (Skip if Admin Official)
              if (getDevice.token !== process.env.ACCESS_TOKEN_WA && companyInfo) {
                const currentBalance = parseFloat(companyInfo.wa_balance);
                companyInfo.wa_balance = currentBalance - HARGA_PER_PESAN;
                await companyInfo.save();
                
                await WhatsappBalanceHistory.create({
                  company_information_id: companyInfo.id,
                  amount: HARGA_PER_PESAN,
                  type: "debit",
                  description: `Kirim pesan ke ${item.number}`
                });
              }

              // Save outgoing message to history (Only if device has an ID)
              if (getDevice.id) {
                const savedMessage = await WhatsappHistory.create({
                  whatsapp_module_id: getDevice.id,
                  from: getDevice.number,
                  to: item.number.startsWith("0") ? "62" + item.number.slice(1).replace(/\D/g, "") : item.number.replace(/\D/g, ""),
                  message: item.message,
                  messageId: response.data.messages[0].id,
                  type: item.template ? 'template' : 'text',
                  isIncoming: false,
                  status: 'sent',
                  rawResponse: JSON.stringify(response.data)
                });

                // Emit socket event
                const vendorCode = getDevice?.user?.company_information?.vendorCode;
                const eventName = vendorCode ? `whatsapp:new-message:${vendorCode}` : "whatsapp:new-message";
                SocketManager.emit(eventName, savedMessage);
              }
            } else {
              responseRess.success = false;
              responseRess.message = response.data?.error?.message || "Failed to send message";
            }
          }
        }
      }

      return responseRess;
    } catch (error) {
      // Log atau tangani error
      const errorMsg = error.response?.data?.error?.message || error.message;
      console.error("Gagal mengirim pesan:", errorMsg);
      if (error.response?.data) {
        console.error("Response Detail:", JSON.stringify(error.response.data));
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
        where : {
          token : token,
          userId : null
        }
      })
      
      let responseRess = { success: false, message: "Kredensial tidak ditemukan" };
      if (!token || !phoneId) return responseRess;

      for (const item of target) {
        let messageData;
        // 1. Cek riwayat kirim
        let hasHistory = false;
        if (getDevice?.id) {
          const checkHistory = await WhatsappHistory.findOne({
            where: { to: item.number.startsWith("0") ? "62" + item.number.slice(1).replace(/\D/g, "") : item.number.replace(/\D/g, "") }
          });
          if (checkHistory) hasHistory = true;
        }

        if (hasHistory) {
          // 2. Jika ada riwayat, kirim pesan teks biasa
          messageData = {
            type: "text",
            text: { body: item.message, preview_url: true }
          };
        } else {
          // 3. Jika pesan pertama, gunakan template
          if (item.template) {
            if (typeof item.template === 'string') {
              // Jika template berupa string (nama template)
              messageData = {
                type: "template",
                template: {
                  name: item.template,
                  language: { code: "id" },
                  components: [
                    {
                      type: "body",
                      parameters: [{ type: "text", text: item.message.replace(/[\n\r\t]/g, " ").replace(/\s{2,}/g, " ").trim() }]
                    }
                  ]
                }
              };
            } else {
              // Jika template berupa object
              messageData = {
                type: "template",
                template: {
                  name: item.template.name,
                  language: item.template.language || { code: "id" },
                  components: item.template.components || []
                }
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
                    parameters: [{ type: "text", text: item.message.replace(/[\n\r\t]/g, " ").replace(/\s{2,}/g, " ").trim() }]
                  }
                ]
              }
            };
          }
        }

        const options = {
          method: "POST",
          url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          data: {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: item.number.startsWith("0") ? "62" + item.number.slice(1).replace(/\D/g, "") : item.number.replace(/\D/g, ""),
            ...messageData
          },
        };

        const response = await axios.request(options);
        if (response.data?.messages) {
          responseRess.success = true;
          responseRess.message = "Message sent successfully";

          // Tetap catat history jika ada deviceId
          if (getDevice?.id) {
            const savedMessage = await WhatsappHistory.create({
              whatsapp_module_id: getDevice.id,
              from: "OFFICIAL",
              to: item.number.startsWith("0") ? "62" + item.number.slice(1).replace(/\D/g, "") : item.number.replace(/\D/g, ""),
              message: item.message,
              messageId: response.data.messages[0].id,
              type: item.template ? 'template' : 'text',
              isIncoming: false,
              status: 'sent',
              rawResponse: JSON.stringify(response.data)
            });
            SocketManager.emit("whatsapp:new-message", savedMessage);
          }
        }
      }
      return responseRess;
    } catch (error) {
      const errorMsg = error.response?.data?.error?.message || error.message;
      console.error("Gagal mengirim pesan (Admin):", errorMsg);
      if (error.response?.data) {
        console.error("Response Detail (Admin):", JSON.stringify(error.response.data));
      }
      return { success: false, message: errorMsg };
    }
  }

  // Mengonversi nomor lokal ke format internasional dengan awalan 62
  static convertToInternationalFormat(number) {
    if (number.startsWith("0")) {
      return "62" + number.slice(1) + "@c.us"; // Format untuk whatsapp-web.js
    }
    return number + "@c.us";
  }
}

export default WhatsappClient;
