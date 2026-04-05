import dotenv from "dotenv";
import { DateTime } from "luxon";
import { setTimeout } from "timers/promises";
import { RouterOSAPI } from "node-routeros";
import { paramsLogins, isolateCustomer } from "./helper/HelperAll.js";
import Member from "./models/Member.js";
import VendorMikrotik from "./models/VendorMikrotik.js";
import Vendor from "./models/Vendor.js";
import CompanyInformation from "./models/CompanyInformation.js";
import Users from "./models/Users.js";

dotenv.config();

async function testAllVendorsParallel() {
  const companyId = "223898108"; 
  console.log(`\n🧪 [PARALLEL TEST] Menguji Semua MikroTik untuk Company: ${companyId}`);

  try {
    const company = await CompanyInformation.findOne({
      where: { vendorCode: companyId },
    });

    if (!company) return console.error("❌ Perusahaan tidak ditemukan.");

    const getAllVendor = await Vendor.findAll({
      where: { companyInformationId: company.id },
    });

    console.log(`📦 Ditemukan ${getAllVendor.length} Vendor MikroTik. Mencoba koneksi paralel...`);

    // Inisialisasi semua koneksi secara paralel
    const connections = await Promise.all(
      getAllVendor.map(async (v, index) => {
        const config = await VendorMikrotik.findOne({
          where: { id: v.vendorMikrotikId },
          raw: true,
        });

        if (!config) return { id: v.id, status: "No Config" };

        const client = new RouterOSAPI(paramsLogins(config));
        client.on("error", (err) => console.error(` [Vendor ${v.id}] Error:`, err.message));

        try {
          // Timeout koneksi 10 detik
          await Promise.race([
            client.connect(),
            new Promise((_, reject) => global.setTimeout(() => reject(new Error("Timeout")), 10000))
          ]);
          return { id: v.id, ip: config.ipOrDns, status: "SUCCESS", client };
        } catch (err) {
          return { id: v.id, ip: config.ipOrDns, status: `FAILED: ${err.message}`, client: null };
        }
      })
    );

    console.log("\n📊 Ringkasan Hasil Koneksi Paralel:");
    console.table(connections.map(c => ({ VendorID: c.id, IP: c.ip, Status: c.status })));

    // Cleanup: Tutup semua yang terbuka
    for (const conn of connections) {
      if (conn.client) conn.client.close();
    }

    console.log("\n✨ [SUCCESS] Pengetesan paralel selesai.");
  } catch (error) {
    console.error("\n❌ [FATAL ERROR]:", error.message);
  } finally {
    process.exit(0);
  }
}

testAllVendorsParallel();
