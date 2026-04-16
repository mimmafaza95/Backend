import { createJobsSuspendMember } from "./src/helper/job/JobsSuspendMember.js";
import CompanyInformation from "./src/models/CompanyInformation.js";
import VendorBilling from "./src/models/VendorBilling.js";

async function runTest() {
  try {
    // Mencari data perusahaan aktif secara otomatis untuk testing
    const company = await CompanyInformation.findOne({ where: { status: 1 , vendorCode : '223825251'} });
    
    if (!company) {
      console.log("❌ Tidak ada perusahaan aktif ditemukan di database.");
      process.exit(1);
    }

    const billing = await VendorBilling.findOne({ where: { userId: company.userId, isActive: true } });
    
    if (!billing) {
      console.log(`❌ Tidak ada billing aktif ditemukan untuk user ID ${company.userId}`);
      process.exit(1);
    }

    const dataTest = {
      type: "TRIGGER_REMINDER_OR_SUSPEND",
      companyId: company.vendorCode,
      billingId: billing.id,
      userId: company.userId,
    };

    console.log(`🚀 Mengirim Job Parent untuk: ${company.name} (${company.vendorCode})`);
    console.log(`Data: `, dataTest);

    await createJobsSuspendMember(dataTest);

    console.log("✅ Job Parent berhasil dimasukkan ke antrean BullMQ.");
    console.log("Sistem akan memecah process ke member secara otomatis.");
    console.log("Silakan cek log di terminal 'npm run dev' untuk detail proses per member.");
    
    // Beri waktu sebentar agar job terkirim sebelum script mati
    setTimeout(() => process.exit(0), 1000);

  } catch (error) {
    console.error("❌ Terjadi kesalahan saat trigger:", error);
    process.exit(1);
  }
}

runTest();
