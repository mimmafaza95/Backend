import WhatsappClient from "./src/helper/WhatsapClient.js";
import WhatsappModule from "./src/models/WhatsappModule.js";

const testRegisterTemplate = async () => {
    console.log("=== TEST REGISTRASI TEMPLATE META ===\n");

    // Cari device official yang ada di database
    const device = await WhatsappModule.findOne({
        where: { deviceType: "official" },
    });

    if (!device) {
        console.error("❌ Tidak ada device official di database!");
        process.exit(1);
    }

    console.log(`Device ditemukan: ${device.id} (${device.name || 'No Name'})`);
    console.log(`WABA ID: ${device.wabaId}`);
    console.log(`Phone Number ID: ${device.phoneNumberId}\n`);

    console.log("Mendaftarkan 3 template universal ke Meta...\n");

    try {
        const result = await WhatsappClient.registerUniversalTemplates(device.id);
        
        console.log("=== HASIL REGISTRASI ===");
        console.log("Success:", result.success);
        console.log("Message:", result.message);
        
        if (result.results?.length > 0) {
            console.log("\n📋 Detail template:");
            result.results.forEach(r => {
                console.log(`  ✅ ${r.name}: ${r.message || 'Berhasil didaftarkan'}`);
                if (r.data) console.log(`     ID: ${r.data.id}, Status: ${r.data.status}`);
            });
        }
        
        if (result.errors?.length > 0) {
            console.log("\n⚠️ Template gagal:");
            result.errors.forEach(e => {
                console.log(`  ❌ ${e.name}: ${e.message}`);
                if (e.details) console.log(`     Detail: ${e.details}`);
            });
        }
    } catch (error) {
        console.error("❌ Error:", error.message || error);
    }

    process.exit(0);
};

testRegisterTemplate();
