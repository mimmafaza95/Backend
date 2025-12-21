import WhatsappClient from "../helper/WhatsapClient.js";
import dotenv from 'dotenv'
import { getWhatsappQueue } from "../helper/job/jobWhatsappBot.js";
dotenv.config()

export const startWhatsappQueue = (companyId) => {
    const queue = getWhatsappQueue(companyId)
    queue.process(async (datas) => {
        const { body, token } = datas.data
        await WhatsappClient.sendMessage(body, token)
        return {
            success: true,
            message: "Successfully"
        }
    })
}