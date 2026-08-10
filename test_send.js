import dotenv from "dotenv";
dotenv.config();

import axios from "axios";
import db from "./src/config/database.js";
import WhatsappModule from "./src/models/WhatsappModule.js";

const DEVICE_ID = 60;

async function test() {
  try {
    await db.authenticate();
    const device = await WhatsappModule.findByPk(DEVICE_ID);
    if (!device) { console.log("Device not found"); process.exit(1); }

    // Parse headers
    let headers = { "Content-Type": "application/json" };
    if (device.apiHeaders) {
      headers = { ...headers, ...JSON.parse(device.apiHeaders) };
    }
    for (const key in headers) {
      headers[key] = String(headers[key])
        .replace(/\[token\]/g, device.token || "")
        .replace(/\[device_id\]/g, String(device.id || ""));
    }

    // Simulate no parameters (includeParameters = false)
    const parametersJson = "[]";
    const templateStr = device.apiPayloadTemplate
      .replace(/\[number\]/g, "62895626930305")
      .replace(/\[message\]/g, "Test kirim pesan dari Wiku")
      .replace(/\[template_name\]/g, "1217_client_hubungi_kondar")
      .replace(/"?\[parameters_json\]"?/g, parametersJson)
      .replace(/\[token\]/g, device.token || "")
      .replace(/\[device_id\]/g, String(device.id || ""));

    console.log("Payload After Replace:", templateStr);
    const payload = JSON.parse(templateStr);
    console.log("\nFinal Payload:", JSON.stringify(payload, null, 2));

    console.log("\nSending...");
    const sendData = await axios({
      method: "POST",
      url: device.apiUrl,
      headers,
      data: payload,
      timeout: 30000,
    });

    console.log("\n=== RESPONSE ===");
    console.log("Status:", sendData.status);
    console.log("Data:", JSON.stringify(sendData.data, null, 2));

  } catch (error) {
    console.error("\n=== ERROR ===");
    console.error("Message:", error.message);
    if (error.response) {
      console.error("Status:", error.response.status);
      console.error("Data:", JSON.stringify(error.response.data, null, 2));
    }
  } finally {
    await db.close();
  }
}

test();
