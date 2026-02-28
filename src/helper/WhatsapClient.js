import WhatsappModule from "../models/WhatsappModule.js";
import * as Sentry from "@sentry/node";
import axios from "axios";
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

        // if(getDevice.deviceType == 'api'){
        //   for (let i = 0; i < target.length; i++) {
        //     const element = target[i];
        //     const options = {
        //       method: "POST",
        //       url: `https://graph.facebook.com/v22.0/${getDevice.phoneNumberId}/messages`,
        //       headers: {
        //         "Content-Type": "application/json",
        //         Authorization: `Bearer ${getDevice.token}`,
        //       },
        //       data: {
        //         messaging_product: "whatsapp",
        //         to: target[0].number,
        //         type: "text",
        //         text: {
        //           body: target[0].message,
        //         },
        //       },
        //     };

        //     const response = await axios.request(options);
        //     responseRess.success = response.data?.success || false;
        //     responseRess.message = response.data?.message || "";

        //   }
        // }
      }

      return responseRess;
    } catch (error) {
      // Log atau tangani error
      console.error("Gagal mengirim pesan:", error.message);
      return { success: false, message: error.message };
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
