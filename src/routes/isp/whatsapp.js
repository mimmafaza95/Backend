import express from "express";
import rateLimit from "express-rate-limit";
import * as VendorWhatsapps from "../../controller/vendor/whatsappController.js";
import { sendIspMessage } from "../../controller/isp/memberController.js";

const whatsappTestLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 10,
  message: "Terlalu banyak percobaan kirim pesan, coba lagi nanti.",
  standardHeaders: true,
  legacyHeaders: false,
});

const router = express.Router();

router.get("/whatsapp/list", VendorWhatsapps.getDeviceList);
router.get("/whatsapp/start/:id", VendorWhatsapps.startWhatsapp);
router.post("/whatsapp/create", VendorWhatsapps.addDeviceWa);
router.post(
  "/whatsapp/test/:id",
  whatsappTestLimiter,
  VendorWhatsapps.testSendWhatsapp,
);
router.put("/whatsapp/update/:id", VendorWhatsapps.updateDevice);
router.delete("/whatsapp/delete/:id", VendorWhatsapps.deleteDevice);
router.get("/whatsapp/logout/:id", VendorWhatsapps.logoutWhatsapp);
router.post("/whatsapp/send_message", sendIspMessage);

export default router;
