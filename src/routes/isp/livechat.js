import express from "express";
import LiveChatController from "../../controller/vendor/liveChatController.js";

const router = express.Router();

// Tab Keluhan Pelanggan (Task Management)
router.get("/live-chat/tasks", LiveChatController.getTaskConversations);
router.get("/live-chat/tasks/:taskId/messages", LiveChatController.getTaskMessages);
router.post("/live-chat/tasks/:taskId/send", LiveChatController.sendTaskMessage);
router.post("/live-chat/tasks/start", LiveChatController.startNewTask);
router.post("/live-chat/tasks/:taskId/transfer", LiveChatController.transferTask);
router.post("/live-chat/tasks/:taskId/mark-read", LiveChatController.markTaskRead);

// Tab WhatsApp
router.get("/live-chat/whatsapp/conversations", LiveChatController.getWhatsAppConversations);
router.get("/live-chat/whatsapp/:phone/messages", LiveChatController.getWhatsAppMessages);
router.post("/live-chat/whatsapp/send", LiveChatController.sendWhatsApp);
router.post("/live-chat/whatsapp/:phone/create-task", LiveChatController.createTaskFromWhatsApp);
router.get("/live-chat/whatsapp/devices", LiveChatController.getWhatsAppDevices);
router.post("/live-chat/whatsapp/:phone/mark-read", LiveChatController.markWhatsAppRead);

export default router;
