import db from "../src/config/database.js";
import axios from "axios";

async function main() {
  try {
    const [rows] = await db.query(
      "SELECT id, deviceType, token, wabaId, phoneNumberId, userId, status FROM whatsapp_module WHERE id = 435"
    );
    console.log("Device:", JSON.stringify(rows, null, 2));

    if (rows.length > 0) {
      const device = rows[0];

      if (device.deviceType === "official" && device.wabaId) {
        const metaBody = [
          "Pendaftaran Pelanggan Baru",
          "",
          "Nama: {{1}}",
          "No. WhatsApp: {{2}}",
          "",
          "Cek task instalasi di dashboard WIKU",
        ].join("\n");

        const options = {
          method: "POST",
          url: `https://graph.facebook.com/v22.0/${device.wabaId}/message_templates`,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${device.token}`,
          },
          data: {
            name: "pendaftaran",
            category: "UTILITY",
            language: "id",
            components: [
              {
                type: "BODY",
                text: metaBody,
                example: {
                  body_text: [
                    ["John Doe", "08123456789"],
                  ],
                },
              },
            ],
          },
        };

        console.log("Registering template 'pendaftaran' to Meta...");
        const response = await axios.request(options);
        console.log("Success:", JSON.stringify(response.data, null, 2));
      } else {
        console.log(
          `Device type: "${device.deviceType}", wabaId: "${device.wabaId}". Need official + wabaId.`
        );
      }
    }
  } catch (err) {
    const errData = err.response?.data?.error;
    if (errData?.error_subcode === 2388024) {
      console.log("Template 'pendaftaran' sudah terdaftar di Meta.");
    } else {
      console.error("Error:", errData || err.message);
    }
  } finally {
    await db.close();
  }
}

main();
