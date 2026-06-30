import db from "../src/config/database.js";

async function main() {
  try {
    console.log("Connecting to database...");
    const [rows] = await db.query(
      "SELECT id, deviceType, token, wabaId, phoneNumberId, userId, status FROM whatsapp_module WHERE id = 435"
    );
    console.log("Device:", JSON.stringify(rows, null, 2));
  } catch (err) {
    console.error("Error:", err?.message || err);
  } finally {
    await db.close();
    console.log("Done");
  }
}

main();
