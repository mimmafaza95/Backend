import express from "express";
import Auth from "./auth.js";
import routerIspAuth from "./isp/auth.js";
import routerIspPayment from "./isp/payment.js";
import routerIspBilling from "./isp/billing.js";
import routerIspDashboard from "./isp/dashboard.js";
import routerIspMitra from "./isp/mitra.js";
import routerIspMember from "./isp/member.js";
import routerIspNetwork from "./isp/network.js";
import routerIspMaster from "./isp/master.js";
import routerIspWhatsapp from "./isp/whatsapp.js";
import routerIspTask from "./isp/task.js";
import routerIspLiveChat from "./isp/livechat.js";
import routerIspReport from "./isp/report.js";
import routerIspSettings from "./isp/settings.js";
import routerIspLanding from "./isp/landing.js";
import * as LandingControl from "../controller/isp/landingController.js";
import routerWa from "./whatsapp.js";
import * as SmtpVendor from "../controller/vendor/smtpController.js";
import * as LiveChatPublic from "../controller/isp/liveChatPublicController.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { RoleIspOrMitra } from "../middleware/RoleIspOrMitra.js";
import {
  updateImageProfile,
  getNotification,
  readNotification,
  readALlNotification,
  deleteNotification,
} from "../controller/authentication.js";
import {
  getPaymentMethodList,
  getListVendor,
  getVoucherList,
  checkoutVoucher,
  updateSubs,
} from "../controller/index.js";
import * as Payments from "../controller/paymentController.js";
import ScheduleRoute from "./schedule.js";
import {
  getListPackages,
  getCheckoutStatus,
  getCompanyInfo,
  getListCompanySubs,
} from "../controller/index.js";
import {
  getIspPackages,
  createIspPackage,
  updateIspPackage,
  deleteIspPackage,
} from "../controller/ispPackageController.js";
import * as webHooks from "../controller/webhook.js";
import UserSubscribtion from "../models/UserSubscribtion.js";
import { receiveDataQueues } from "../services/polling/receiveQueues.js";
import * as SnmpMonitor from "../controller/vendor/snmpMonitoring.js";
import { ispActivityLogger } from "../controller/vendor/dashboardController.js";
import * as PublicRegister from "../controller/public/registerController.js";

const router = express.Router();

router.get("/", (req, res) => {
  res.sendStatus(403);
});

router.use("/wa", routerWa);

// Auth
router.use(Auth);
router.use("/isp", routerIspAuth);
router.use("/schedule", ScheduleRoute);

// Public: live chat pelanggan (pusat bantuan) — tanpa auth
router.post("/help/start", LiveChatPublic.startChat);
router.post("/help/send", LiveChatPublic.sendMessage);
router.get("/help/messages/:taskId", LiveChatPublic.getMessages);

// ADMIN
router.get("/cek_payment_status", Payments.checkPaymentStatus);
// Halaman public pembayaran (guest, tanpa auth) — mengikuti platform /member/*
router.get("/member/payment_method_list", Payments.guestPaymentMethodList);
router.post("/member/billing/payment", Payments.guestBillingPayment);
router.get("/proxy-image", async (req, res) => {
  try {
    const { url } = req.query;
  
    const fetch = (await import("node-fetch")).default;
    const response = await fetch(url);
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const contentType = response.headers.get("content-type") || "image/png";
    const base64 = `data:${contentType};base64,${buffer.toString("base64")}`;
    return res.json({ success: true, data: base64 });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
});
router.get("/seo/payment", Payments.seoPaymentPage);
router.get("/seo/form", PublicRegister.seoFormPage);
router.get("/checkout_status", getCheckoutStatus);
router.get("/activate_user", webHooks.activateUsers);
router.post("/receive_data_device", webHooks.receiveUpdateDevice);
router.post("/receive_message_device", webHooks.receiveMessageDevice);

// Google OAuth callback SMTP (diakses oleh Google, tanpa auth)
router.get("/isp/smtp/google/callback", SmtpVendor.googleCallback);

// ISP (owner ISP + mitra). Guard umum, lalu route per domain di src/routes/isp/*.
router.use("/isp", verifyToken, RoleIspOrMitra, ispActivityLogger);
router.use("/isp", routerIspPayment);
router.use("/isp", routerIspBilling);
router.use("/isp", routerIspDashboard);
router.use("/isp", routerIspMitra);
router.use("/isp", routerIspMember);
router.use("/isp", routerIspNetwork);
router.use("/isp", routerIspMaster);
router.use("/isp", routerIspWhatsapp);
router.use("/isp", routerIspTask);
router.use("/isp", routerIspLiveChat);
router.use("/isp", routerIspReport);
router.use("/isp", routerIspSettings);
router.use("/isp", routerIspLanding);

router.post("/update_image_profile", verifyToken, updateImageProfile);
router.get("/update_subs", updateSubs);

// OTHER
router.post("/payment/receive_notif", Payments.receiveNotif);
router.post("/payment/dana_notif_listener", Payments.danaNotifListener);

router.get("/package_vendor/list", getListPackages);

router.get("/notification", verifyToken, getNotification);
router.put("/notification/read/:id", verifyToken, readNotification);
router.post("/notification/read_all", verifyToken, readALlNotification);
router.delete("/notification/delete/:id", verifyToken, deleteNotification);

router.get("/payment_method_list", getPaymentMethodList);

router.get("/isp_package/list", getIspPackages);
router.post("/isp_package/create", createIspPackage);
router.put("/isp_package/update/:id", updateIspPackage);
router.delete("/isp_package/delete/:id", deleteIspPackage);
router.get("/vendor_list", getListVendor);
router.get("/account_list/:id", getVoucherList);

router.get("/company_info/:id", getCompanyInfo);
router.get("/company_list", getListCompanySubs);

// PUBLIC REGISTER (No Auth Required)
router.get("/public/branding", PublicRegister.getPublicBranding);
router.get("/public/packages", PublicRegister.getPublicIspPackages);
router.get("/public/landing/team", LandingControl.getPublicTeamMembers);
router.get("/public/landing/content", LandingControl.getPublicLandingContent);
router.get("/public/landing/gallery", LandingControl.getPublicGallery);
router.get(
  "/public/register/config/:vendorCode",
  PublicRegister.getRegisterConfig,
);
router.get(
  "/public/register/packages/:vendorCode",
  PublicRegister.getPublicPackages,
);
router.get(
  "/public/register/regions/:vendorCode",
  PublicRegister.getPublicRegions,
);
router.get(
  "/public/register/sales/:vendorCode",
  PublicRegister.getPublicSales,
);
router.post("/public/register/submit", PublicRegister.submitRegister);

router.post("/monitoring_receive", receiveDataQueues);
router.post("/session_event", webHooks.receiveSessionEvent);

router.post("/user_subscribe", async (req, res) => {
  try {
    const { subscription, userId, type } = req.body;

    // Normalize format
    const fcmRaw =
      typeof subscription === "string"
        ? subscription
        : JSON.stringify(subscription);

    // 1. Find if THIS token already exists (regardless of user)
    const existingToken = await UserSubscribtion.findOne({
      where: {
        fcm: fcmRaw,
        type,
      },
    });

    if (userId) {
      if (!existingToken) {
        // Create new
        await UserSubscribtion.create({
          userId: Number(userId),
          fcm: fcmRaw,
          fcmAuth: subscription?.["keys"]?.["auth"] || null,
          type,
        });
      } else {
        // Update existing to THIS user
        await UserSubscribtion.update(
          {
            userId: Number(userId),
            fcmAuth: subscription?.["keys"]?.["auth"] || null,
            fcm: fcmRaw,
          },
          { where: { id: existingToken.id } },
        );
      }
    }

    res.status(201).json({
      success: true,
      message: "Token berhasil disinkronkan",
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
});

router.get("/start/polling", SnmpMonitor.startMonitor);


export default router;
