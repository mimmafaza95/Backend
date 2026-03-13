import express from "express";
import * as waPayment from "../controller/whatsapp/waPaymentController.js";

const router = express.Router();

// Root path will be /api/wa (defined in index.js)
router.get("/check-session/:sessionId", waPayment.checkSession);
router.get("/check-billing/:customerCode", waPayment.checkBillingByCode);
router.post("/pay-billing", waPayment.payBillingWA);

export default router;
