import express from "express";
import routerMember from "./member.js";
import routeVendor from "./vendor.js";
import routerAdmin from "./admin.js";
import VoucherRoute from "./voucher.js";
import ResellerRoute from "./reseller.js";
import AffiliateRoute from "./affiliate.js";
import Auth from "./auth.js";
import routerIspAuth from "./isp/auth.js";
import routerWa from "./whatsapp.js";
import * as SmtpVendor from "../controller/vendor/smtpController.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { RoleVendor } from "../middleware/RoleVendor.js";
import { RoleMember } from "../middleware/RoleMember.js";
import { RoleAdmin } from "../middleware/RolesAdmin.js";
import { RoleReseller } from "../middleware/RoleReseller.js";
import { RoleAffiliate } from "../middleware/RoleAffiliate.js";
import { RoleIsp } from "../middleware/RoleIsp.js";
import Sequelize from "sequelize";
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
import * as IspPkg from "../controller/isp/packageController.js";
import * as IspTax from "../controller/isp/taxController.js";
import * as IspDisc from "../controller/isp/discountController.js";
import {
  getDashboardAnalytics,
} from "../controller/isp/dashboardController.js";
import {
  getMitraList,
  getMitraDetail,
  getMitraStats,
  getMitraCustomers,
  createMitra,
  updateMitra,
  deleteMitra,
  getIspOdpList,
  getOwnCustomers,
  getOwnCustomerDetail,
} from "../controller/isp/mitraController.js";
import {
  getIspMikrotikList,
  createIspMikrotik,
  updateIspMikrotik,
  deleteIspMikrotik,
  testIspMikrotikConnection,
  getIspMikrotikSummary,
  getIspMikrotikHealth,
  requestIspVpn,
  getIspMikrotikProfileList,
  getIspMikrotikUserList,
} from "../controller/isp/mikrotikController.js";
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
import * as AiInstructions from "../controller/admin/aiInstructionController.js";
import * as PublicRegister from "../controller/public/registerController.js";
import * as PublicAffiliateShop from "../controller/public/affiliateShopController.js";
import { createMemberDirect, updateMemberDirect, deleteMemberDirect, changeSuspendDirect, changeDisableDirect, bulkDeleteDirect, bulkSuspendDirect, bulkDisableDirect, sendIspMessage, remoteRouterIsp, updateRemoteIsp } from "../controller/isp/memberController.js";
import * as VendorWhatsapps from "../controller/vendor/whatsappController.js";
import * as VendorMessageTemplate from "../controller/vendor/messageTemplateController.js";
import * as VendorBilling from "../controller/vendor/billingConteoller.js";
import { getIspRegionList } from "../controller/isp/regionController.js";
import * as Inventory from "../controller/vendor/inventoryController.js";
import * as CoaController from "../controller/vendor/coaController.js";
import Member from "../models/Member.js";
import { Op } from "sequelize";
import Vendor from "../models/Vendor.js";
import VendorSubscription from "../models/VendorSubscription.js";
import Package from "../models/Package.js";
import HistoryPayment from "../models/HistoryPayment.js";
import RekeningVendor from "../models/RekeningVendor.js";
import db from "../config/database.js";

const router = express.Router();

router.get("/", (req, res) => {
  res.sendStatus(403);
});

router.use("/wa", routerWa);

router.use(VoucherRoute);
// Auth
router.use(Auth);
router.use("/isp", routerIspAuth);
router.use("/schedule", ScheduleRoute);
// ADMIN
router.post("/member/billing/payment", paymentBilling);
router.get("/cek_payment_status", Payments.checkPaymentStatus);
router.get("/proxy-qris", proxyDownloadQRIS);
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
router.get("/member/payment_method_list", getListPaymentChannel);
router.get("/member/flip_payment_channel", getFlipPaymentChannel);
router.get("/activate_user", webHooks.activateUsers);
router.post("/receive_data_device", webHooks.receiveUpdateDevice);
router.use("/admin", RoleAdmin, routerAdmin);

// MEMBER
router.use("/member", RoleMember, routerMember);
router.use("/reseller", RoleReseller, ResellerRoute);
// AFFILIATE
router.use("/affiliate", verifyToken, RoleAffiliate, AffiliateRoute);
// VENDOR
router.get("/vendor/smtp/google/callback", SmtpVendor.googleCallback);
router.use("/vendor", verifyToken, RoleVendor, routeVendor);

// ISP
router.use("/isp", verifyToken, RoleIsp);
router.get("/isp/dashboard/analytics", getDashboardAnalytics);
router.get("/isp/mitra/list", getMitraList);
router.post("/isp/mitra/create", createMitra);
router.get("/isp/mitra/detail/:id", getMitraDetail);
router.put("/isp/mitra/update/:id", updateMitra);
router.delete("/isp/mitra/delete/:id", deleteMitra);
router.get("/isp/mitra/stats/:id", getMitraStats);
router.get("/isp/mitra/customer/:id", getMitraCustomers);
router.get("/isp/odp/list", getIspOdpList);
router.get("/isp/customer/list", getOwnCustomers);
router.get("/isp/customer/detail/:id", getOwnCustomerDetail);
router.get("/isp/mikrotik/list", getIspMikrotikList);
router.post("/isp/mikrotik/create", createIspMikrotik);
router.put("/isp/mikrotik/update/:id", updateIspMikrotik);
router.delete("/isp/mikrotik/delete/:id", deleteIspMikrotik);
router.post("/isp/mikrotik/test_connection/:id", testIspMikrotikConnection);
router.get("/isp/mikrotik/summary/:id", getIspMikrotikSummary);
router.get("/isp/mikrotik/health/:id", getIspMikrotikHealth);
router.post("/isp/mikrotik/request_vpn/:id", requestIspVpn);
router.get("/isp/mikrotik/list_profile", getIspMikrotikProfileList);
router.get("/isp/mikrotik/list_users", getIspMikrotikUserList);
router.get("/isp/package/list", IspPkg.getIspPackageList);
router.post("/isp/package/create", IspPkg.createIspPackage);
router.put("/isp/package/update/:id", IspPkg.updateIspPackage);
router.delete("/isp/package/delete/:id", IspPkg.deleteIspPackage);
router.get("/isp/tax/list", IspTax.getTaxList);
router.post("/isp/tax/create", IspTax.createTax);
router.put("/isp/tax/update/:id", IspTax.updateTax);
router.delete("/isp/tax/delete/:id", IspTax.deleteTax);
router.get("/isp/discount/list", IspDisc.getDiscountList);
router.post("/isp/discount/create", IspDisc.createDiscount);
router.put("/isp/discount/update/:id", IspDisc.updateDiscount);
router.delete("/isp/discount/delete/:id", IspDisc.deleteDiscount);
router.post("/isp/member/create", createMemberDirect);
router.put("/isp/member/update/:id", updateMemberDirect);
router.put("/isp/member/change_suspend/:id", changeSuspendDirect);
router.put("/isp/member/change_disable/:id", changeDisableDirect);
router.post("/isp/member/bulk_suspend", bulkSuspendDirect);
router.post("/isp/member/bulk_disable", bulkDisableDirect);
router.post("/isp/member/bulk_delete", bulkDeleteDirect);
router.get("/isp/whatsapp/list", VendorWhatsapps.getDeviceList);
router.get("/isp/message_template/list", VendorMessageTemplate.getTemplateList);
router.get("/isp/billing/list", VendorBilling.billingList);
router.post("/isp/whatsapp/send_message", sendIspMessage);
router.get("/isp/member/remote_router/:id", remoteRouterIsp);
router.put("/isp/mikrotik/update_remote/:id", updateRemoteIsp);
router.delete("/isp/member/delete/:id", deleteMemberDirect);
router.get("/isp/region/list", getIspRegionList);
router.get("/isp/inventory/item/list", Inventory.getItems);
router.get("/isp/inventory/item/available-stocks/:itemId", Inventory.getAvailableStocks);
router.get("/isp/chart_of_account/list", CoaController.listCoa);

router.post("/update_image_profile", verifyToken, updateImageProfile);
router.get("/update_subs", updateSubs);

// OTHER
router.post("/payment/receive_notif", Payments.receiveNotif);
router.post("/payment/dana_notif_listener", Payments.danaNotifListener);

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

router.get("/isp_package/list", getIspPackages);
router.post("/isp_package/create", createIspPackage);
router.put("/isp_package/update/:id", updateIspPackage);
router.delete("/isp_package/delete/:id", deleteIspPackage);
router.get("/vendor_list", getListVendor);
router.get("/account_list/:id", getVoucherList);
router.post("/voucher_checkout", checkoutVoucher);

router.get("/company_info/:id", getCompanyInfo);
router.get("/company_list", getListCompanySubs);

// PUBLIC REGISTER (No Auth Required)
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

// PUBLIC AFFILIATE SHOP (No Auth Required)
router.get("/public/shop/products", PublicAffiliateShop.getPublicProducts);
router.get("/public/shop/categories", PublicAffiliateShop.getPublicCategories);

router.post("/monitoring_receive", receiveDataQueues);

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
