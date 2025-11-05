import { WhatsappBroadcast } from "../helper/job/jobWhatsappBot.js";
import WhatsappClient from "../helper/WhatsapClient.js";
import dotenv from 'dotenv'
import axios from "axios";
dotenv.config()

WhatsappBroadcast.process(async (datas) => {
    const { body , token} = datas.data
    await WhatsappClient.sendMessage(body, token)
    return {
        success: true,
        message: "Successfully"
    }
})