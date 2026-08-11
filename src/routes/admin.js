import express from "express";
import * as paymentMethods from "../controller/admin/paymentMethod.js";
import * as packageses from "../controller/admin/packageController.js";
import * as Vendors from "../controller/admin/vendorController.js";
import * as Coas from "../controller/admin/coaController.js";
import * as WaController from "../controller/admin/whatsappController.js";
import * as dashboards from "../controller/admin/dashboardController.js";
import * as dashboardAnalytics from "../controller/admin/dashboardAnalyticsController.js";
import * as Paymets from "../controller/admin/paymentController.js";
import * as VoucherController from "../controller/admin/voucherOnline.js";
import * as Vouchers from "../controller/vendor/voucherController.js";
import * as LogController from "../controller/admin/LogActivityController.js";
import * as Payments from "../controller/admin/HistoryPaymentController.js";
import * as Financial from "../controller/admin/financialController.js";
import * as UsersAdmin from "../controller/admin/userController.js";
import * as Broadcast from "../controller/admin/broadcastController.js";
import * as Notifications from "../controller/admin/notificationController.js";
import * as Announcement from "../controller/admin/announcementController.js";
import * as AiInstructions from "../controller/admin/aiInstructionController.js";
import * as System from "../controller/admin/systemController.js";
import * as Support from "../controller/admin/supportController.js";
import * as VpnController from "../controller/admin/vpnController.js";
import * as FirewallController from "../controller/admin/firewallController.js";
import * as SnmpOid from "../controller/admin/snmpOidController.js";
import * as AffiliateController from "../controller/admin/affiliateController.js";
import * as CrmController from "../controller/admin/crmController.js";
import * as AffiliateShopController from "../controller/admin/affiliateShopController.js";
import { runSettlePayment } from "../controller/scheduleController.js";

const router = express.Router();

router.get("/manual_settle", async (req, res) => {
  try {
    const settledCount = await runSettlePayment();
    res.json({
      success: true,
      message: `Manual settle processed ${settledCount} transactions.`,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// Dashboard Analytics Routes
router.get("/dashboard_summary", dashboards.summaryCard);
router.get("/dashboard/analytics", dashboardAnalytics.getDashboardAnalytics);
router.get("/dashboard/details", dashboardAnalytics.getDashboardDetails);
router.get("/dashboard/company-stats", dashboardAnalytics.getCompanyStats);
router.get(
  "/dashboard/transaction-analytics",
  dashboardAnalytics.getTransactionAnalytics,
);
router.get(
  "/dashboard/voucher-analytics",
  dashboardAnalytics.getVoucherAnalytics,
);
router.get("/payment_method/list", paymentMethods.getPaymentMethodList);
router.post("/payment_method/create", paymentMethods.createPaymentMethod);
router.put("/payment_method/update/:id", paymentMethods.updatePaymentMethod);
router.delete("/payment_method/delete/:id", paymentMethods.deletePaymentMethod);

router.get("/package/list", packageses.getListPackage);
router.post("/package/create", packageses.createPackage);
router.put("/package/update/:id", packageses.updatePackage);

router.get("/vendor/list", Vendors.listVendor);
router.get("/vendor/detail/:id", Vendors.vendorDetail);
router.get("/vendor/stats/:id", Vendors.getVendorStats);
router.get("/vendor/subscription-history/:id", Vendors.getSubscriptionHistory);
router.get("/vendor/timeline/:id", Vendors.getVendorTimeline);
router.get("/vendor/transactions/:id", Vendors.getVendorTransactions);
router.get("/vendor/export", Vendors.exportVendorData);
router.put("/vendor/update_profile/:id", Vendors.updateVendorProfile);
router.put("/vendor/update_package/:id", Vendors.updatePackageVendor);
router.put("/vendor/update_permission/:id", Vendors.updatePermissions);
router.put("/vendor/update_status/:id", Vendors.updateSubscriptionStatus);
router.put("/vendor/extend_subscription/:id", Vendors.extendSubscription);
router.post("/vendor/bulk_update_status", Vendors.bulkUpdateStatus);
router.post("/vendor/bulk_extend", Vendors.bulkExtendSubscription);
router.delete("/vendor/cleanup_vpn", Vendors.cleanupVpnAccess);
router.delete("/vendor/cleanup_user", Vendors.cleanupUsers);
router.delete("/vendor/delete/:id", Vendors.deleteUser);
router.get("/vendor/impersonate/:id", Vendors.impersonateVendor);


router.get("/coa/list", Coas.listCoa);
router.post("/coa/create", Coas.createCoa);
router.put("/coa/update/:id", Coas.updateCoaList);
router.delete("/coa/delete/:id", Coas.deleteCoas);

router.get("/whatsapp/get_status", WaController.getStatusDevice);
router.post("/whatsapp/create", WaController.createDevice);
router.delete("/whatsapp/delete/:id", WaController.deleteDevice);
router.get("/whatsapp/start/:id", WaController.startWhatsapp);
router.get("/whatsapp/stop", WaController.stopWhatsapp);
router.post("/whatsapp/send_message", WaController.sendMessage);
router.post(
  "/whatsapp/test/:id",
  WaController.testSendWhatsapp,
);
router.post(
  "/whatsapp/send_message_follow_up",
  WaController.sendMessageFollowUp,
);
router.get("/whatsapp/history", WaController.getWhatsappHistory);

router.get("/history_payment/withdraw/list", Paymets.requesetWithdraw);
router.post("/history_payment/withdraw/manual", Paymets.createManualWithdraw);
router.put("/history_payment/withdraw/approve/:id", Paymets.approveRequest);
router.get("/history_payment/list", Payments.getHistoryPayment);

// Financial Management Routes
router.get("/financial/overview", Financial.getFinancialOverview);
router.get(
  "/financial/subscription-payments",
  Financial.getSubscriptionPayments,
);
router.get("/financial/export", Financial.exportFinancialData);
router.get("/financial/revenue-analytics", Financial.getRevenueAnalytics);

router.get("/voucher_online/list", VoucherController.voucherShopList);
router.get(
  "/voucher_online/transaction/:id",
  VoucherController.historyPaymentVoucher,
);
router.get("/voucher/resend_voucher/:id", Vouchers.sendVoucher);

router.get("/log_activity", LogController.getLogActivity);
router.post("/log_activity/delete", LogController.deleteLog);

// User & Access Management Routes
router.get("/users/admin/list", UsersAdmin.listAdmin);
router.post("/users/admin/create", UsersAdmin.createAdmin);
router.get("/users/admin/detail/:id", UsersAdmin.getAdminDetail);
router.put("/users/admin/update/:id", UsersAdmin.updateAdmin);
router.delete("/users/admin/delete/:id", UsersAdmin.deleteAdmin);
router.get("/users/map-locations", UsersAdmin.getMapLocations);

// Communication Tools Routes
router.get("/communication/broadcast/list", Broadcast.listBroadcasts);
router.post("/communication/broadcast/whatsapp", Broadcast.sendWABroadcast);
router.delete("/communication/broadcast/delete/:id", Broadcast.deleteBroadcast);

router.get(
  "/communication/notifications/list",
  Notifications.listNotifications,
);
router.post(
  "/communication/notifications/create",
  Notifications.createNotification,
);
router.delete(
  "/communication/notifications/delete/:id",
  Notifications.deleteNotification,
);

// Announcement Routes
router.get("/announcements/list", Announcement.getAnnouncements);
router.post("/announcements/create", Announcement.createAnnouncement);
router.put("/announcements/update/:id", Announcement.updateAnnouncement);
router.delete("/announcements/delete/:id", Announcement.deleteAnnouncement);
router.put("/announcements/toggle/:id", Announcement.toggleAnnouncementStatus);

// AI Instruction Management
router.get("/ai_instruction/list", AiInstructions.getAiInstructions);
router.post("/ai_instruction/create", AiInstructions.createAiInstruction);
router.put("/ai_instruction/update/:id", AiInstructions.updateAiInstruction);
router.delete("/ai_instruction/delete/:id", AiInstructions.deleteAiInstruction);
router.get(
  "/ai_instruction/active",
  AiInstructions.getActiveInstructionInternal,
);

// System Monitoring Route
router.get("/system/stats", System.getSystemStats);

// Support Management
router.get("/support/tickets", Support.listTickets);
router.get("/support/ticket/:id", Support.ticketDetail);
router.post("/support/ticket/:id/reply", Support.adminReply);
router.post("/support/ticket/:id/resolve", Support.resolveTicket);
router.delete("/support/ticket/:id", Support.deleteTicket);

// VPN Server Management Routes
router.get("/vpn/users", VpnController.getVpnUsers);
router.post("/vpn/users/create", VpnController.createVpnUser);
router.put("/vpn/users/update/:username", VpnController.updateVpnUser);
router.delete("/vpn/users/delete/:username", VpnController.deleteVpnUser);
router.get("/vpn/status", VpnController.getVpnStatus);
router.post("/vpn/service/control", VpnController.controlVpnService);
router.get("/vpn/connections", VpnController.getActiveConnections);
router.get("/vpn/logs", VpnController.getVpnLogs);
router.post("/vpn/disconnect/:username", VpnController.disconnectVpnUser);
router.get("/vpn/config", VpnController.getVpnConfig);

// Firewall Management Routes
router.get("/firewall/rules", FirewallController.getFirewallRules);
router.post("/firewall/block", FirewallController.blockIp);
router.post("/firewall/unblock", FirewallController.unblockIp);
router.post("/firewall/save", FirewallController.saveFirewall);

// Traffic Monitoring Routes
// router.get("/traffic/stats", TrafficController.getTrafficStats);
// router.get("/traffic/interfaces", TrafficController.getNetworkInterfaces);

// SNMP OID Management
router.get("/snmp/oid/list", SnmpOid.listOids);
router.post("/snmp/oid/create", SnmpOid.createOid);
router.put("/snmp/oid/update/:id", SnmpOid.updateOid);
router.delete("/snmp/oid/delete/:id", SnmpOid.deleteOid);

// Affiliate Management Routes
router.get("/affiliate/list", AffiliateController.listAffiliates);
router.get("/affiliate/detail/:id", AffiliateController.getAffiliateDetail);
router.get("/affiliate/referrals/:id", AffiliateController.getAffiliateReferrals);
router.get("/affiliate/payouts/:id", AffiliateController.getAffiliatePayouts);

// ====== CRM Management Routes ======

// Dashboard
router.get("/crm/dashboard", CrmController.getDashboardCrm); // For admin
router.get("/crm/dashboard-sales", CrmController.getSalesDashboard); // For sales

// Leads
router.get("/crm/leads/list", CrmController.listLeads);
router.get("/crm/leads/my-leads", CrmController.listMyLeads);
router.get("/crm/leads/detail/:id", CrmController.getLeadDetail);
router.post("/crm/leads/create", CrmController.createLead);
router.put("/crm/leads/update/:id", CrmController.updateLead);
router.delete("/crm/leads/delete/:id", CrmController.deleteLead);
router.post("/crm/leads/assign/:id", CrmController.assignLead);
router.post("/crm/leads/convert/:id", CrmController.convertLead);

// Follow-ups
router.post("/crm/leads/:leadId/follow-ups", CrmController.createFollowUp);

// Expired Companies (for lead generation)
router.get("/crm/expired-companies", CrmController.getExpiredCompanies);
router.post("/crm/expired-companies/generate-leads", CrmController.autoGenerateLeads);

// Sales List
router.get("/crm/sales/list", CrmController.getSalesList);

// Sales Targets
router.get("/crm/sales/targets", CrmController.getMyTargets); // For sales: get own targets
router.post("/crm/sales/targets", CrmController.setSalesTarget); // For admin: set targets
router.get("/crm/sales/targets/all", CrmController.getAllSalesTargets); // For admin: view all

// ====== Affiliate Shop Management Routes ======
router.get("/affiliate_shop/list", AffiliateShopController.listProducts);
router.get("/affiliate_shop/detail/:id", AffiliateShopController.getProductDetail);
router.post("/affiliate_shop/create", AffiliateShopController.createProduct);
router.post("/affiliate_shop/create_crawl", AffiliateShopController.createProductWithCrawl);
router.post("/affiliate_shop/crawl", AffiliateShopController.crawlProduct);
router.post("/affiliate_shop/bulk_import", AffiliateShopController.bulkImport);
router.put("/affiliate_shop/update/:id", AffiliateShopController.updateProduct);
router.put("/affiliate_shop/toggle/:id", AffiliateShopController.toggleProductStatus);
router.delete("/affiliate_shop/delete/:id", AffiliateShopController.deleteProduct);

export default router;
