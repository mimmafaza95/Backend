import { sendNotifUser } from "./src/helper/WebPush.js";
import dotenv from "dotenv";

dotenv.config();

/**
 * Script for testing mobile push notifications
 * targeting userId 2.
 * Run with: node testNotif.js
 */
const testMobileNotification = async () => {
    const targetUserId = [2]; // Target userId dari user
    
    // Test 1: Payload Objek (dengan URL Navigasi)
    const testPayload = {
        title: "Testing Notifikasi Wiku 🚀",
        message: "Ini adalah tes notifikasi mobile dengan payload navigasi. Klik untuk buka transaksi!",
        url: "/transaction", // Rute internal mobile
        type: "test"
    };

    console.log("-----------------------------------------");
    console.log(`📤 Mengirim Notifikasi ke userId: ${targetUserId.join(', ')}`);
    console.log(`📦 Payload:`, testPayload);
    
    try {
        const result = await sendNotifUser(targetUserId, testPayload);
        console.log("✅ Hasil:", result);
    } catch (error) {
        console.error("❌ Error:", error.message);
    }

    // Test 2: Payload String (backward compatibility)
    // console.log("-----------------------------------------");
    // console.log(`📤 Mengirim Notifikasi String Sederhana...`);
    // try {
    //     const resultString = await sendNotifUser(targetUserId, "Ini pesan testing dalam format STRING mentah.");
    //     console.log("✅ Hasil String:", resultString);
    // } catch (error) {
    //     console.error("❌ Error String:", error.message);
    // }

    console.log("-----------------------------------------");
    process.exit(0);
};

testMobileNotification();
