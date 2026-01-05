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

                    if (getFcm[i].type == 'web') {
                        await webpush.sendNotification(JSON.parse(subscription), JSON.stringify(message), {
                            TTL: 60,
                            headers: {
                                "Content-Type": "application/json"
                            }
                        })
                    }

                    if (getFcm[i].type == 'android' || getFcm[i].type == 'ios') {
                        await sendPushNotification(subscription, message?.title ?? 'Notifikasi', message?.message ?? 'Pesan baru')
                    }

                } catch (error) {
                    console.log(error, 'ini error notif')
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
        console.log(error)
        return {
            success: false,
            message: error.toString()
        }
    }
}
