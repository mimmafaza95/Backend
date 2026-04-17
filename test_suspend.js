import { createJobsSuspendMember } from "./src/helper/job/JobsSuspendMember.js";
import CompanyInformation from "./src/models/CompanyInformation.js";
import VendorBilling from "./src/models/VendorBilling.js";

async function runTest() {
  try {
    // Mengambil companyId dari argumen terminal (index ke-2)
    const inputCompanyId = process.argv[2];

    if (!inputCompanyId) {
      console.log("❌ Silakan masukkan vendorCode. Contoh: npx babel-node test_suspend.js 223813303");
      process.exit(1);
    }

    // Mencari data perusahaan berdasarkan input
    const company = await CompanyInformation.findOne({ 
      where: { 
        status: 1, 
        vendorCode: inputCompanyId 
      } 
    });
    
    if (!company) {
      console.log(`❌ Perusahaan dengan vendorCode ${inputCompanyId} tidak ditemukan atau tidak aktif.`);
      process.exit(1);
    }

    const billing = await VendorBilling.findOne({ 
      where: { 
        userId: company.userId, 
        isActive: true 
      } 
    });
    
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

    console.log(`\n🚀 Mengirim Job Parent untuk: ${company.name} (${company.vendorCode})`);
    console.log(`- Billing ID: ${billing.id}`);
    console.log(`- User ID: ${company.userId}`);

    await createJobsSuspendMember(dataTest);

    console.log("\n✅ Job Parent berhasil dimasukkan ke antrean BullMQ.");
    console.log("Sistem akan memecah process ke member secara otomatis.");
    console.log("Silakan cek log di terminal 'npm run dev' untuk detail proses per member.\n");
    
    setTimeout(() => process.exit(0), 1000);

  } catch (error) {
    console.error("❌ Terjadi kesalahan saat trigger:", error);
    process.exit(1);
  }
}

runTest();
