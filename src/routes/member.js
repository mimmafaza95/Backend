import express from "express";
import * as onlineUser from "../controller/member/onlineController.js";
import * as Billings from "../controller/member/billingController.js";
import * as passwordControl from "../controller/member/passwordController.js";
import * as Profiles from "../controller/member/profileController.js";
import * as dashboardController from "../controller/member/dashboardController.js";
import { resetPassword } from "../controller/vendor/settings.js";
import * as supportController from "../controller/member/supportController.js";
import * as acsController from "../controller/member/acsController.js";

const router = express.Router();

router.get("/user_list", dashboardController.getUserList);
router.get("/bandwidth_usage", dashboardController.getMemberBandwidthUsage);
router.get(
  "/bandwidth_traffic_log",
  dashboardController.getBandwidthTrafficLog,
);

// BILLING
router.get("/billing/list", Billings.billingsList);
router.get("/billing/get", Billings.getBilling);

router.get("/user_online/list", onlineUser.getUserOnline);
router.delete("/user_online/delete", onlineUser.deletUserOnline);

router.post("/reset_password_wifi", passwordControl.resetPasswordWifi);

router.get("/profile", Profiles.getProfile);
router.post("/profile/reset_password", resetPassword);

router.get("/support/chat_list", supportController.chatList);
router.post("/support/send_message", supportController.sendMessage);

// ACS
router.get("/acs/get", acsController.getdeviceMember);
router.post("/acs/update_parameter", acsController.updateParameterAcsMember);
router.get("/acs/check_device", acsController.checkDevice);

// Create Invoice (Bayar di Awal)
router.post("/billing/create_invoice", Billings.createInvoice);
export default router;
