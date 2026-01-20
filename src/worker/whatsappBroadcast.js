import WhatsappClient from "../helper/WhatsapClient.js";
import dotenv from "dotenv";
import { getWhatsappQueue } from "../helper/job/jobWhatsappBot.js";
dotenv.config();

const starterWorkerList = new Set();

export const startWhatsappQueue = (companyId) => {
  const queue = getWhatsappQueue(companyId);
  if (starterWorkerList.has(companyId)) {
    return;
  }
  queue.process(async (datas) => {
    const { body, token } = datas.data;
    const sendMessage = await WhatsappClient.sendMessage(body, token);
    if (!sendMessage?.success) {
      throw new Error(sendMessage?.message || "Gagal mengirim pesan");
    }
    return {
      success: true,
      message: "Successfully",
    };
  });

  starterWorkerList.add(companyId);
};
