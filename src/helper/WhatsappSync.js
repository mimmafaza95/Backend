import WhatsappModule from "../models/WhatsappModule.js";
import dotenv from "dotenv";
dotenv.config();

export const syncOfficialWhatsapp = async () => {
    try {
        const token = process.env.ACCESS_TOKEN_WA;
        const phoneId = process.env.PHONE_NUMBER_ID;
        const wabaId = process.env.WABA_ID;

        if (!token || !phoneId) {
            console.log("[WA-SYNC] Credentials not complete in .env, skipping sync.");
            return;
        }

        // Cari apakah sudah ada device official admin
        const exist = await WhatsappModule.findOne({
            where: {
                userId: null,
                deviceType: 'waba_official'
            }
        });

        if (exist) {
            // Update jika ada perubahan data dari .env
            if (exist.token !== token || exist.phoneNumberId !== phoneId || exist.wabaId !== wabaId) {
                await exist.update({
                    token: token,
                    phoneNumberId: phoneId,
                    wabaId: wabaId,
                    status: 1 // Pastikan aktif
                });
                console.log("[WA-SYNC] Official WhatsApp credentials updated from .env");
            }
        } else {
            // Buat baru jika belum ada
            await WhatsappModule.create({
                name: "Official WhatsApp Business",
                number: "OFFICIAL", // Placeholder, actual number usually fetched via API if needed
                token: token,
                phoneNumberId: phoneId,
                wabaId: wabaId,
                deviceType: 'waba_official',
                status: 1,
                userId: null
            });
            console.log("[WA-SYNC] Official WhatsApp device created from .env");
        }
    } catch (error) {
        console.error("[WA-SYNC] Error syncing official whatsapp:", error.message);
    }
};
