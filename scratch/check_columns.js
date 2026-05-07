import db from "../src/config/database.js";

async function checkColumns() {
  try {
    const [results] = await db.query("SHOW COLUMNS FROM vendor_billing");
    console.log("Columns in vendor_billing:");
    console.table(results);
    process.exit(0);
  } catch (error) {
    console.error("Error fetching columns:", error);
    process.exit(1);
  }
}

checkColumns();
