import express from "express";
import * as Billing from "../../controller/vendor/billingConteoller.js";

const router = express.Router();

// Konfigurasi penagihan (mengikuti platform: /vendor/billing/*)
router.get("/billing/list", Billing.billingList);
router.post("/billing/update", Billing.updateBilling);

export default router;
