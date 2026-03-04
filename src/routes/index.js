import express from "express";
import routerMember from "./member.js";
import routeVendor from "./vendor.js";
import routerAdmin from "./admin.js";
import VoucherRoute from "./voucher.js";
import ResellerRoute from "./reseller.js";
import Auth from "./auth.js";
import * as SmtpVendor from "../controller/vendor/smtpController.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { RoleVendor } from "../middleware/RoleVendor.js";
import { RoleMember } from "../middleware/RoleMember.js";
import { RoleAdmin } from "../middleware/RolesAdmin.js";
import { RoleReseller } from "../middleware/RoleReseller.js";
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
  paymentBilling,
  getListPaymentChannel,
  getFlipPaymentChannel,
  proxyDownloadQRIS,
} from "../controller/member/billingController.js";
import * as webHooks from "../controller/webhook.js";
import UserSubscribtion from "../models/UserSubscribtion.js";
import { receiveDataQueues } from "../services/polling/receiveQueues.js";
import * as SnmpMonitor from "../controller/vendor/snmpMonitoring.js";
import Users from "../models/Users.js";
import { listPermission } from "../config/listPermission.js";
import UserPermissions from "../models/UserPermissions.js";
import { Op } from "sequelize";
import * as AiInstructions from "../controller/admin/aiInstructionController.js";
import Vendor from "../models/Vendor.js";
import { getJournalByInvoice } from "../controller/index.js";
import ChartOfAccount from "../models/ChartOfAccount.js";
import HistoryPayment from "../models/HistoryPayment.js";
import {
  createJournalPaymentSubs,
  createJournalPaymentVoucher,
} from "../helper/HelperAll.js";
import { createProxyMiddleware } from "http-proxy-middleware";

const router = express.Router();

router.use("/router-proxy", (req, res, next) => {
  // URL format: /router-proxy/{target_host}/path...
  // The target_host should include the port if not 80 (e.g., 103.127.136.223:6767)
  const urlParts = req.path.split("/").filter(Boolean);
  if (urlParts.length < 1) {
    return res
      .status(400)
      .send("Invalid proxy URL. Format: /router-proxy/{host_and_port}/...");
  }

  const host = urlParts[0];
  const target = `http://${host}`;

  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathRewrite: (path) => {
      // Since we are mounted at /router-proxy, the path here is /host_and_port/path
      // We need to remove the first segment
      return path.replace(`/${host}`, "") || "/";
    },
    logger: console,
    secure: false, // Don't verify SSL certs for routers
    on: {
      proxyReq: (proxyReq, req, res) => {
        // Remove some headers that might cause issues
        proxyReq.removeHeader("Origin");
      },
      proxyRes: (proxyRes, req, res) => {
        // Remove frame protection headers to allow iframe display
        delete proxyRes.headers["x-frame-options"];
        delete proxyRes.headers["content-security-policy"];
      },
      error: (err, req, res) => {
        console.error("Proxy Error:", err);
        if (!res.headersSent) {
          res.status(500).send("Gagal terhubung ke router: " + err.message);
        }
      },
    },
  })(req, res, next);
});

router.get("/", (req, res) => {
  res.sendStatus(403);
});

router.use(VoucherRoute);
// Auth
router.use(Auth);
router.use("/schedule", ScheduleRoute);
// ADMIN
router.post("/member/billing/payment", paymentBilling);
router.get("/cek_payment_status", Payments.checkPaymentStatus);
router.get("/proxy-qris", proxyDownloadQRIS);
router.get("/proxy-image", async (req, res) => {
  try {
    const { url } = req.query;
    if (!url || !url.includes("storage.googleapis.com")) {
      return res.status(400).json({ success: false, message: "Invalid URL" });
    }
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
router.get("/checkout_status", getCheckoutStatus);
router.get("/member/payment_method_list", getListPaymentChannel);
router.get("/member/flip_payment_channel", getFlipPaymentChannel);
router.get("/activate_user", webHooks.activateUsers);
router.post("/receive_data_device", webHooks.receiveUpdateDevice);
router.use("/admin", RoleAdmin, routerAdmin);

// MEMBER
router.use("/member", RoleMember, routerMember);
router.use("/reseller", RoleReseller, ResellerRoute);
// VENDOR
router.get("/vendor/smtp/google/callback", SmtpVendor.googleCallback);
router.use("/vendor", verifyToken, RoleVendor, routeVendor);
router.post("/update_image_profile", verifyToken, updateImageProfile);
router.get("/update_subs", updateSubs);

// OTHER
router.post("/payment/receive_notif", Payments.receiveNotif);

router.post("/payment/voucher_pay", Payments.paymentVoucer);
router.get("/package_vendor/list", getListPackages);
router.get(
  "/ai_instruction/active",
  AiInstructions.getActiveInstructionInternal,
);

router.get("/notification", verifyToken, getNotification);
router.put("/notification/read/:id", verifyToken, readNotification);
router.post("/notification/read_all", verifyToken, readALlNotification);
router.delete("/notification/delete/:id", verifyToken, deleteNotification);

router.get("/payment_method_list", getPaymentMethodList);

router.get("/vendor_list", getListVendor);
router.get("/account_list/:id", getVoucherList);
router.post("/voucher_checkout", checkoutVoucher);

router.get("/company_info/:id", getCompanyInfo);
router.get("/company_list", getListCompanySubs);

router.get("/update_coa_penagih", async (req, res) => {
  try {
    const getUserPenagih = await Users.findAll({
      where: {
        roleName: "Penagih",
      },
      include: {
        model: ChartOfAccount,
        required: false,
      },
    });
    // return res.json(getUserPenagih)
    let output = [];
    for (let i = 0; i < getUserPenagih.length; i++) {
      const element = getUserPenagih[i];
      if (!element.chart_of_account) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const lastCoa = await ChartOfAccount.findOne({
          where: {
            accountNo: {
              [Op.like]: `%1.1.8.%`,
            },
          },
          order: [["accountNo", "DESC"]],
        });

        let nextNo = "1.1.8.001";
        if (lastCoa && lastCoa.accountNo.startsWith("1.1.8")) {
          const lastNum = parseInt(lastCoa.accountNo.split(".").pop());
          nextNo = `1.1.8.${String(lastNum + 1).padStart(3, "0")}`;
        }
        const coaName = `Kas Kolektor - ${element.name}`;
        output.push({
          accountNo: nextNo,
          accountName: coaName,
          accountType: "Aset",
          description: `Akun kas penampungan untuk kolektor ${element.name}`,
          userId: element.id,
        });
        await ChartOfAccount.create({
          accountNo: nextNo,
          accountName: coaName,
          accountType: "Aset",
          description: `Akun kas penampungan untuk kolektor ${element.name}`,
          userId: element.id,
        });
      }
    }
    return res.json({
      success: true,
      data: output,
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
});

router.post("/monitoring_receive", receiveDataQueues);

router.get("/update_data_permission", async (req, res) => {
  try {
    const getUser = await Users.findAll({
      where: {
        role: "vendor",
        userId: null,
      },
    });

    await UserPermissions.update(
      {
        name: listPermission.toString(),
      },
      {
        where: {
          userId: {
            [Op.in]: getUser.map((item) => item.id),
          },
        },
      },
    );

    for (let i = 0; i < getUser.length; i++) {
      const element = getUser[i];
      const getVendor = await Vendor.findAll({
        where: {
          userId: element.id,
        },
      });
    }

    return res.json({
      success: true,
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
});

router.post("/user_subscribe", async (req, res) => {
  try {
    const { subscription, userId, type } = req.body;
    const getFcm = await UserSubscribtion.findOne({
      where: {
        fcm: JSON.stringify(subscription),
        type,
      },
    });

    if (userId) {
      if (!getFcm) {
        await UserSubscribtion.create({
          userId: Number(userId),
          fcm:
            typeof subscription == "string"
              ? subscription
              : JSON.stringify(subscription),
          fcmAuth: subscription?.["keys"]?.["auth"] || null,
          type,
        });
      } else {
        await UserSubscribtion.update(
          {
            userId: Number(userId),
            fcm:
              typeof subscription == "string"
                ? subscription
                : JSON.stringify(subscription),
            fcmAuth: subscription?.["keys"]?.["auth"] || null,
            type,
          },
          { where: { id: getFcm.id } },
        );
      }
    }
    res.status(201).json({
      success: true,
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
});

router.get("/start/polling", SnmpMonitor.startMonitor);
router.get("/monitor_device", SnmpMonitor.getDevice);

router.get("/get_device", async (req, res) => {
  const data = await Mikrotik.findAll();
  return res.json({
    success: true,
    data,
  });
});

router.get("/update_journal", getJournalByInvoice);

router.get("/test_journal", async (req, res) => {
  try {
    const { invoiceId } = req.query;
    const getHistoryPayment = await HistoryPayment.findOne({
      where: {
        invoiceId: invoiceId,
      },
    });
    const output = await createJournalPaymentVoucher(getHistoryPayment.id);
    return res.json({
      success: true,
      output,
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
});

export default router;
