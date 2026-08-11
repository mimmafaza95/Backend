import express from "express";
import * as waPayment from "../controller/whatsapp/waPaymentController.js";

import * as waWebhook from "../controller/whatsapp/waWebhookController.js";
import * as waChat from "../controller/whatsapp/whatsappChatController.js";

const router = express.Router();

// Root path will be /api/wa (defined in index.js)
router.get("/check-session/:sessionId", waPayment.checkSession);
router.get("/check-billing/:customerCode", waPayment.checkBillingByCode);
router.post("/pay-billing", waPayment.payBillingWA);
router.post("/fonnte-webhook", waPayment.fonntePaymentWebhook);

// Official WA Webhook
router.get("/webhook", waWebhook.verifyWebhook);
router.post("/webhook", waWebhook.receiveWebhook);

// Embedded Signup Callback
router.post("/facebook-callback", waWebhook.handleFacebookCallback);

// Chat History & Dashboard
router.get("/chats", waChat.getConversations);
router.get("/customer-chats", waChat.getCustomerChats);
router.get("/messages", waChat.getMessages);
router.get("/balance", waChat.getBalance);
router.get("/balance-history", waChat.getBalanceHistory);
router.get("/topup-history", waChat.getTopUpHistory);
router.post("/create-topup", waChat.createTopUp);
router.post("/send-message", waChat.sendMessage);
router.post("/mark-as-read", waChat.markAsRead);
router.post("/delete-conversation", waChat.deleteConversation);
router.get("/media/:mediaId", waChat.getMedia);

export default router;
