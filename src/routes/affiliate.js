import express from "express";
import * as AffiliateDashboard from "../controller/affiliate/dashboardController.js";

const router = express.Router();

router.get("/dashboard", AffiliateDashboard.getDashboard);
router.get("/referrals", AffiliateDashboard.getReferrals);
router.post("/withdraw", AffiliateDashboard.requestWithdraw);
router.get("/withdraw_history", AffiliateDashboard.getWithdrawHistory);

export default router;
