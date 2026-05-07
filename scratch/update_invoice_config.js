import db from "../src/config/database.js";

async function updateDb() {
  try {
    await db.query("ALTER TABLE vendor_billing ADD COLUMN IF NOT EXISTS invoiceFooter TEXT;");
    await db.query("ALTER TABLE vendor_billing ADD COLUMN IF NOT EXISTS invoiceNote TEXT;");
    console.log("Database updated successfully");
    process.exit(0);
  } catch (error) {
    console.error("Error updating database:", error);
    process.exit(1);
  }
}

updateDb();
