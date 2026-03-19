import webpush from "web-push";
import UserSubscribtion from "../models/UserSubscribtion.js";
import { sendPushNotification } from "./mobilePushNotif.js";
import { Op } from "sequelize";

const publicVapidKey = 'BEYTKdjxiujTu3FGRgBfO-GICjtxtXIxhabvEenKah_LBt5Q0lqjBkf1hFDZBE-n63ffcOpzSkclOfMrVV0Ohts';
const privateVapidKey = 'K8FRKJVPYFmHtprFZI-QyUqBfCErKvJlHCocz0CPjro';

webpush.setVapidDetails(
    'mailto:adehotspot2@gmail.com',
    publicVapidKey,
    privateVapidKey
);

export const sendNotifUser = async (userId, message) => {
    try {
        const getFcm = await UserSubscribtion.findAll({
            where: {
                userId: {
                    [Op.in]: userId
                }
            }
        })
        if (getFcm.length > 0) {
            for (let i = 0; i < getFcm.length; i++) {
                const subscription = getFcm[i].fcm
                await new Promise(resolve => setTimeout(resolve, 1000))
                try {
                    // Handle cases where message is a string or an object
                    let title = "Notifikasi";
                    let body = "Pesan baru";
                    let payload = { url: "" };

                    if (typeof message === "object" && message !== null) {
                        title = message.title ?? "Notifikasi";
                        body = message.message ?? "Pesan baru";
                        payload.url = message.url ?? "";
                        payload.type = message.type ?? "notif";
                    } else if (typeof message === "string") {
                        body = message;
                    }

                    if (getFcm[i].type == "web") {
                        await webpush.sendNotification(JSON.parse(subscription), JSON.stringify(message), {
                            TTL: 60,
                            headers: {
                                "Content-Type": "application/json"
                            }
                        })
                    }

                    if (getFcm[i].type == "android" || getFcm[i].type == "ios") {
                        let fcmToken = subscription;
                        try {
                            // If the token was stored as an object {"token":"..."}, parse it
                            const parsed = JSON.parse(subscription);
                            if (parsed && parsed.token) {
                                fcmToken = parsed.token;
                            }
                        } catch (e) {
                            // Already raw string or null
                        }
                        await sendPushNotification(fcmToken, title, body, payload)
                    }

                    } catch (error) {
                        console.error(`❌ Gagal mengirim notifikasi ke ID ${getFcm[i].id}:`, error.message);
                        await UserSubscribtion.destroy({
                            where: {
                                id: getFcm[i].id
                            }
                        })
                    }
            }
        }

        return {
            success: true,
            message: "Notif berhasil di kirim"
        }
    } catch (error) {
        return {
            success: false,
            message: error.toString()
        }
    }
}
