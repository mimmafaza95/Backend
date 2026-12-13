import express from "express";
import * as Settings from "../../controller/vendor/settings.js";
import * as Dashboard from "../../controller/vendor/dashboardController.js";

const router = express.Router();

// Payment settings (Tripay, biaya admin, metode aktif, rekening)
// Nama endpoint mengikuti platform: /vendor/payment_settings/get|update → /isp/payment_settings/get|update
router.get("/payment_settings/get", Settings.getPaymentSettings);
router.post("/payment_settings/update", Settings.updatePaymentSettings);
router.get("/payment_settings/channels", Settings.getTripayChannels);
router.get("/payment_settings/bank", Settings.getBankAccount);
router.post("/payment_settings/bank", Settings.saveBankAccount);

// Withdrawal (mitra -> ISP). Nama endpoint mengikuti platform:
// POST /vendor/withdraw, GET /vendor/withdraw_history, GET /vendor/withdraw/pending_summary
router.get("/withdraw/balance", Dashboard.getWithdrawBalance);
router.post("/withdraw", Dashboard.createWithdrawal);
router.get("/withdraw_history", Dashboard.getWithdrawalList);
router.get("/withdraw/pending_summary", Dashboard.pendingWithdrawRequestSummary);
router.put("/withdraw/status/:id", Dashboard.updateWithdrawalStatus);

export default router;
