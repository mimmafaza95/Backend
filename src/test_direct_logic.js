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
import VendorRegion from "./models/VendorRegion.js";
import VendorOdp from "./models/vendorOdp.js";
import VendorPackage from "./models/VendorPackage.js";

dotenv.config();

async function testDirectLogic() {
  const companyId = "223898108"; 
  console.log(`\n🧪 [DIRECT TEST] Menguji Logika Fungsi untuk Company: ${companyId}`);

  try {
    const company = await CompanyInformation.findOne({
      where: { vendorCode: companyId },
    });

    if (!company) {
      console.error("❌ Perusahaan tidak ditemukan di database.");
      return;
    }

    const getAllVendor = await Vendor.findAll({
      where: { companyInformationId: company.id },
    });

    const vendorIds = getAllVendor.map((item) => item.id);
    console.log(`🔍 Mencari member untuk Vendor IDs: ${vendorIds.join(", ")}`);

    // Ambil member TANPA filter isolir: false agar ada datanya
    const members = await Member.findAll({
      where: {
        vendorId: vendorIds,
        status: 1,
      },
      include: [
        { model: Users, attributes: ["name", "email"] },
      ],
      limit: 5, 
    });

    console.log(`📦 Ditemukan ${members.length} member untuk diproses.`);

    // Test Koneksi MikroTik
    const firstVendor = getAllVendor[0];
    const mikrotikConfig = await VendorMikrotik.findOne({
      where: { id: firstVendor.vendorMikrotikId },
      raw: true,
    });

    if (mikrotikConfig) {
      console.log(`📡 Mencoba koneksi MikroTik ke ${mikrotikConfig.ipOrDns}...`);
      const client = new RouterOSAPI(paramsLogins(mikrotikConfig));
      
      client.on("error", (err) => console.error(" MikroTik Socket Error:", err.message));

      try {
        const connectPromise = client.connect();
        const timeoutPromise = (async () => {
          await setTimeout(10000); // 10 detik
          throw new Error("Timeout Connection");
        })();

        await Promise.race([connectPromise, timeoutPromise]);
        console.log("✅ Koneksi MikroTik BERHASIL.");
        
        console.log("🛠️ Mencoba simulasi pengambilan data MikroTik...");
        const result = await client.write("/ip/arp/print", ["?limit=1"]);
        console.log("✅ Berhasil membaca data dari MikroTik.");
        
        client.close();
      } catch (err) {
        console.error(`❌ Pengetesan MikroTik GAGAL: ${err.message}`);
      }
    }

    console.log("\n✨ [SUCCESS] Pengetesan logika fungsi selesai.");
  } catch (error) {
    console.error("\n❌ [FATAL ERROR] Script pengetesan crash:", error.message);
  } finally {
    process.exit(0);
  }
}

testDirectLogic();
