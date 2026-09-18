import express from "express";
import rateLimit from "express-rate-limit";

const emailTestLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 menit
  max: 3, // Maksimal 3 kali test per menit
  message: {
    success: false,
    message: "Terlalu banyak percobaan kirim email. Silakan tunggu 1 menit.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const whatsappTestLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 3,
  message: {
    success: false,
    message: "Terlalu banyak percobaan kirim WhatsApp. Silakan tunggu 1 menit.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
import * as Members from "../controller/vendor/memberController.js";
import * as UserHotspot from "../controller/vendor/hotspotController.js";
import {
  getMikrotikConfig,
  mikrotikCreate,
  mikrotikConfigUpdate,
  deleteMikrotik,
  requestNewVpn,
  testConnectionMikrotik,
  updateHostRemote,
  getMikrotikSummary,
  getMikrotikHealth,
  updateLocationMikrotik,
} from "../controller/vendor/mikrotikController.js";
import * as SmtpVendor from "../controller/vendor/smtpController.js";
import * as Profile from "../controller/vendor/profileController.js";
import * as Billing from "../controller/vendor/billingConteoller.js";
import * as Package from "../controller/vendor/packageController.js";
import * as Settings from "../controller/vendor/settings.js";
import * as BusinessPay from "../controller/vendor/businessPayment.js";
import * as HistoryPayments from "../controller/vendor/historyPayment.js";
import * as Whatsapps from "../controller/vendor/whatsappController.js";
import * as Dashboard from "../controller/vendor/dashboardController.js";
import * as WhatsappBot from "../controller/vendor/whatsappBot.js";
import * as OdpControl from "../controller/vendor/odpController.js";
import * as Vouchers from "../controller/vendor/voucherController.js";
import * as Radius from "../controller/vendor/radiusController.js";
import * as UserManage from "../controller/vendor/permissionController.js";
import * as SearchController from "../controller/vendor/searchController.js";
import LiveChatController from "../controller/vendor/liveChatController.js";
import * as Reseller from "../controller/vendor/voucherReseller.js";
import * as Journals from "../controller/vendor/journalController.js";
import * as Reports from "../controller/vendor/reportController.js";
import * as Task from "../controller/vendor/taskController.js";
import * as TaskStatus from "../controller/vendor/statusTaskController.js";
import * as MemberDashboard from "../controller/vendor/memberDashboardController.js";
import * as TaxController from "../controller/vendor/taxController.js";
import * as DiscountController from "../controller/vendor/discountController.js";
import * as coaController from "../controller/vendor/coaController.js";
import * as LogMikrotik from "../controller/vendor/logMikrotik.js";
import * as MikrotikAssistant from "../controller/vendor/mikrotikAssistantController.js";
import * as AiBilling from "../controller/vendor/aiBillingController.js";
import * as AcsController from "../controller/vendor/genieAcsController.js";
import * as regionControllers from "../controller/vendor/regionController.js";
import * as Monitoring from "../controller/vendor/memberMonitoring.js";
import * as AlertConfig from "../controller/vendor/memberAlertConfigController.js";
import * as ExcelTemplate from "../controller/vendor/excelTemplateController.js";
import * as VoucherTemplates from "../controller/vendor/voucherTemplateController.js";
import * as PdfController from "../controller/vendor/pdfController.js";
import * as Announcement from "../controller/vendor/announcementController.js";
import * as CustomWidget from "../controller/vendor/customWidgetController.js";
import * as MessageTemplateController from "../controller/vendor/messageTemplateController.js";
import * as Support from "../controller/vendor/supportController.js";
import * as Olt from "../controller/vendor/oltController.js";
import * as Inventory from "../controller/vendor/inventoryController.js";
import * as RoleManage from "../controller/vendor/roleController.js";
import * as Collector from "../controller/vendor/collectorController.js";
import * as AppBranding from "../controller/vendor/appSettingController.js";
import * as PwaNotification from "../controller/vendor/pwaNotification.js";
import * as BankMutation from "../controller/vendor/bankMutationController.js";
import * as OltScript from "../controller/vendor/oltScriptController.js";
import * as OltWidget from "../controller/vendor/oltWidgetController.js";

const router = express.Router();

// DASHBOARD
router.get("/dashboard/summary", Dashboard.getBalanceSummary);
router.get("/dashboard/diagram", Dashboard.getDiagram);
router.get("/dashboard/resource_mikrotik", Dashboard.getResourceMikrotik);
router.post("/withdraw", Dashboard.requestWithdraw);
router.get("/withdraw_history", Dashboard.historyWithdraw);
router.get("/withdraw_history/:id", Dashboard.withdrawHistoryDetail);
router.get("/withdraw/pending_summary", Dashboard.pendingWithdrawSummary);
router.get("/dashboard/ai_advice", Dashboard.getAiAdvice);
router.get("/log_activity/list", Dashboard.ActivityList);

router.get("/member/list", Members.listMember);
router.get("/member/list/unassigned", Members.listUnassignedMember);
router.put("/member/assign-odp", Members.assignMemberToOdp);
router.get("/member/detail/:id", Members.detailMember);
router.post("/member/create", Members.createMember);
router.put("/member/update/:id", Members.updateMember);
router.put("/member/update-simple/:id", Members.updateMemberSimple);
router.put("/member/update-location/:id", Members.updateLocation);
router.delete("/member/delete/:id", Members.deleteMember);
router.put("/member/update-port/:id", Members.updateMemberPort);
router.put("/member/bulk-update-port", Members.bulkUpdatePort);
router.put("/member/change_suspend/:id", Members.updateIsolir);
router.put("/member/change_disable/:id", Members.disabledMember);
router.post("/member/bulk_create", Members.bulkSaveMember);
router.put("/member/bulk-update", Members.bulkUpdateMember);
router.post("/member/bulk-delete", Members.bulkDeleteMember);
router.post("/member/upload_excel", Members.uploadExcelMember);
router.get("/member/bulk_isolate/preview", Members.bulkIsolatePreview);
router.post("/member/bulk_isolate/execute", Members.bulkIsolateExecute);
router.get(
  "/member/download_excel_template",
  ExcelTemplate.downloadExcelTemplate,
);
router.get("/member/remote_router/:id", Members.remoteRouterMember);
router.post("/member/ai-analyze-disconnect/:id", Members.aiAnalyzeDisconnect);


router.get("/member/alert_config/list", AlertConfig.getMemberAlertConfigs);
router.get(
  "/member/alert_config/detail/:id",
  AlertConfig.getMemberAlertConfigById,
);
router.post("/member/alert_config/create", AlertConfig.createMemberAlertConfig);
router.put(
  "/member/alert_config/update/:id",
  AlertConfig.updateMemberAlertConfig,
);
router.delete(
  "/member/alert_config/delete/:id",
  AlertConfig.deleteMemberAlertConfig,
);

router.get("/member/dashboard/summary", MemberDashboard.getDashboardSummary);
router.get("/member/dashboard/charts", MemberDashboard.getDashboardCharts);
router.get(
  "/member/dashboard/top_bandwidth_usage",
  MemberDashboard.getTopMemberUsage,
);
router.get("/member/dashboard/alert_logs", MemberDashboard.getMemberAlertLogs);
// TASK MANAGEMENT
router.get("/task/group_list", Task.taskGroupList);
router.post("/task/group_create", Task.taskGroupCreate);
router.post("/task/group_bulk_update", Task.taskGroupBulkUpdate);
router.put("/task/group_update/:id", Task.taskGroupUpdate);
router.delete("/task/group_delete/:id", Task.taskGroupDelete);

router.get("/task/list/:id", Task.taskList);
router.post("/task/create", Task.taskCreate);
router.get("/task/detail/:id", Task.taskDetail);
router.put("/task/update/:id", Task.taskUpdate);
router.put("/task/update_user/:id", Task.taskUpdateUser);
router.post("/task/create_user", Task.taskCreateUser);
router.delete(
  "/task/delete_user/:taskManagementId/:userId",
  Task.taskDeleteUser,
);
router.delete("/task/delete/:id", Task.taskDelete);

router.get("/task/replay/list/:id", Task.taskReplayList);
router.post("/task/replay/create", Task.taskReplayCreate);
router.put("/task/replay/update/:id", Task.taskReplayUpdate);
router.delete("/task/replay/delete/:id", Task.taskReplayDelete);
router.get("/task/replay/like/:id", Task.taskReplayLike);
router.delete("/task/replay/like/:id", Task.taskReplayLikeDelete);
router.get("/task/unread_count", Task.taskUnreadCount);
router.post("/task/mark_as_read/:id", Task.taskMarkAsRead);

// Task Attachments
router.post("/task/attachment/upload", Task.taskAttachmentUpload);
router.get("/task/attachment/list/:id", Task.taskAttachmentList);
router.delete("/task/attachment/delete/:id", Task.taskAttachmentDelete);

// Task Checklist
router.get("/task/checklist/list/:id", Task.taskChecklistList);
router.post("/task/checklist/create", Task.taskChecklistCreate);
router.put("/task/checklist/update/:id", Task.taskChecklistUpdate);
router.delete("/task/checklist/delete/:id", Task.taskChecklistDelete);
router.post("/task/checklist/reorder", Task.taskChecklistReorder);

// Task Mentions
router.post("/task/mention/create", Task.taskMentionCreate);

router.get("/status_task/list", TaskStatus.statusTaskList);
router.post("/status_task/create", TaskStatus.statusTaskCreate);
router.post("/status_task/update", TaskStatus.statusTaskUpdate);
router.delete("/status_task/delete/:id", TaskStatus.statusTaskDelete);

// USER HOTSPOT
router.get("/user_hotspot/list", UserHotspot.getListUSer);
router.get("/user_hotspot/list_profile", UserHotspot.getListProfile);
router.post("/user_hotspot/create", UserHotspot.createUser);
router.put("/user_hotspot/update", UserHotspot.updateUser);
router.delete("/user_hotspot/delete/:id", UserHotspot.deleteUser);
router.get("/user_hotspot/server_profile", UserHotspot.getServerProfile);
router.get("/user_hotspot/online_list/:id", UserHotspot.getUserOnline);
router.put("/user_hotspot/online_list/delete/:id", UserHotspot.deletUserOnline);
router.get("/user_hotspot/active_list/:id", UserHotspot.getHotspotActiveList);

// MIKROTIK
router.get("/mikrotik/list", getMikrotikConfig);
router.post("/mikrotik/create", mikrotikCreate);
router.post("/mikrotik/request_vpn/:id", requestNewVpn);
router.put("/mikrotik/update/:id", mikrotikConfigUpdate);
router.delete("/mikrotik/delete/:id", deleteMikrotik);
router.post("/mikrotik/test_connection/:id", testConnectionMikrotik);
router.put("/mikrotik/update_remote/:id", updateHostRemote);
router.get("/mikrotik/summary/:id", getMikrotikSummary);
router.get("/mikrotik/health/:id", getMikrotikHealth);
router.put("/mikrotik/update-location/:id", updateLocationMikrotik);

// MIKROTIK ASSISTANT (AI)
const noStore = (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
};
router.get("/mikrotik/assistant/config", MikrotikAssistant.getAssistantConfig);
router.post("/mikrotik/assistant/chat/:id", MikrotikAssistant.chatWithAssistant);
router.get("/mikrotik/assistant/sessions/:id", noStore, MikrotikAssistant.listSessions);
router.post("/mikrotik/assistant/sessions/:id", MikrotikAssistant.createSession);
router.get("/mikrotik/assistant/session/:sessionId", noStore, MikrotikAssistant.getSession);
router.put("/mikrotik/assistant/session/:sessionId", MikrotikAssistant.renameSession);
router.delete("/mikrotik/assistant/session/:sessionId", MikrotikAssistant.deleteSession);
router.post("/mikrotik/assistant/analyze/:id", MikrotikAssistant.analyzeMikrotik);
router.post("/mikrotik/assistant/apply/:id", MikrotikAssistant.applyMikrotikFix);

// AI BILLING (saldo & pemakaian)
router.get("/ai/balance", noStore, AiBilling.getBalance);
router.get("/ai/usage", noStore, AiBilling.getUsage);

// LOG MIKROTIK
router.get("/mikrotik_log/list", LogMikrotik.logActivityList);

// SMTP
router.get("/smtp/get", SmtpVendor.getSmtpConfig);
router.get("/smtp/google/auth", SmtpVendor.getGoogleAuthUrl);
router.post("/smtp/create", SmtpVendor.createSmtp);
router.put("/smtp/update/:id", SmtpVendor.updateSmtp);
router.delete("/smtp/delete/:id", SmtpVendor.deleteSmtp);
router.post("/smtp/test/:id", emailTestLimiter, SmtpVendor.testSendEmail);

// BANK MUTATION
router.get("/bank-mutation/list", BankMutation.getMutations);
router.get("/bank-mutation/inbox", BankMutation.getInboxHistory);
router.post("/bank-mutation/sync", BankMutation.syncMutations);
router.post("/bank-mutation/sync-inbox", BankMutation.syncInbox);
router.delete("/bank-mutation/delete/:id", BankMutation.deleteMutation);

// MUTASIBANK WEBHOOK & API
router.post("/webhook/mutasibank", BankMutation.handleMutasiBankWebhook);
router.get("/mutasibank/mutations", BankMutation.fetchMutasiBankMutations);
router.get("/mutasibank/accounts", BankMutation.getMutasiBankAccounts);

// BILLING
router.get("/billing/list", Billing.billingList);
router.post("/billing/create", Billing.createBilling);
router.post("/billing/update", Billing.updateBilling);
router.delete("/billing/delete/:id", Billing.deleteBilling);

// PACKAGE
router.get("/package/list", Package.getPackageList);
router.post("/package/create", Package.createPackage);
router.put("/package/update/:id", Package.updatePackage);
router.delete("/package/delete/:id", Package.deletePackage);
router.get("/package/all_mapping", Package.getAllMappingProfile);

// PROFILE
router.get("/profile", Profile.getProfile);
router.post("/profile/update", Profile.updateProfileUser);
router.put("/profile/layout_settings", Profile.updateLayoutSettings);
router.get("/profile/register_form_config", Profile.getRegisterFormConfig);
router.put("/profile/register_form_config", Profile.updateRegisterFormConfig);
router.post("/update", Profile.updateVendor);
router.post("/update_logo", Profile.updateVendorLogo);
router.get("/payment_settings/get", Settings.getPaymentSetting);
router.post("/payment_settings/update", Settings.updatePaymentSetting);
router.post("/payment_settings/upload_qris", Settings.uploadQrisImage);
router.post("/settings/reset_password", Settings.resetPassword);
router.get("/settings/delete_account", Settings.deleteAccount);
router.get("/settings/payment_method_list", Settings.getPaymentMethodList);
router.get("/settings/package_list", Settings.getPackageList);
router.post("/settings/select_package", Settings.updatePackageVendor);
router.get("/settings/preferences", Settings.getUserPreferences);
router.post("/settings/preferences", Settings.updatePreferences);
router.get("/bank_account", Settings.getBankAccount);

// App Branding
router.get("/app_branding/get", AppBranding.getAppSetting);
router.post("/app_branding/update", AppBranding.updateAppSetting);
router.post("/app_branding/upload_logo", AppBranding.uploadAppLogo);

// History Payment
router.get("/history_payment/list", HistoryPayments.getHistoryPayment);
router.get(
  "/history_payment/list_by_member/:memberId",
  HistoryPayments.getHistoryPaymentByMember,
);
router.get("/history_payment/detail/:invoiceId", HistoryPayments.detailInvoice);
router.post("/history_payment/approve/:id", HistoryPayments.approvePayment);
router.post("/history_payment/create", HistoryPayments.createInvoice);
router.put("/history_payment/update/:id", HistoryPayments.updateInvoice);
router.delete("/history_payment/delete/:id", HistoryPayments.deleteInvoice);
router.post(
  "/history_payment/send_message_customer",
  HistoryPayments.sendWhatsappCustomer,
);
router.post(
  "/history_payment/send_billing_message",
  HistoryPayments.sendBillingMessage,
);
router.get(
  "/history_payment/get_history_balance",
  HistoryPayments.getHistoryBalance,
);
router.get(
  "/history_payment/pending_settlement_summary",
  HistoryPayments.pendingSettlementSummary,
);
router.get(
  "/history_payment/payment_method_filter",
  HistoryPayments.getPaymentMethodFilter,
);
router.get(
  "/history_payment/user_list_filter",
  HistoryPayments.getUserListFilter,
);
router.post(
  "/history_payment/delete_multiple",
  HistoryPayments.deleteMultipleInvoice,
);
router.post(
  "/history_payment/approve_multiple",
  HistoryPayments.approveMultipleInvoice,
);
router.get("/business_payment/list", BusinessPay.getBusinessPaymentList);

// Whatsapp Module
router.get("/whatsapp/list", Whatsapps.getDeviceList);
router.get("/whatsapp/start/:id", Whatsapps.startWhatsapp);
router.post("/whatsapp/create", Whatsapps.addDeviceWa);
router.post(
  "/whatsapp/test/:id",
  whatsappTestLimiter,
  Whatsapps.testSendWhatsapp,
);
router.put("/whatsapp/update/:id", Whatsapps.updateDevice);
router.delete("/whatsapp/delete/:id", Whatsapps.deleteDevice);
router.get("/whatsapp/logout/:id", Whatsapps.logoutWhatsapp);
router.get("/whatsapp/check-apico-templates/:id", Whatsapps.checkApicoTemplates);
router.post("/whatsapp/send_message", Whatsapps.sendMessage);

// Whatsapp Bot
router.get("/whatsapp_bot/list", WhatsappBot.getListBot);
router.get("/whatsapp_bot/queues/list", WhatsappBot.getAllQueuesStatus);
router.get("/whatsapp_bot/queue-status/:id", WhatsappBot.getQueueStatus);
router.post("/whatsapp_bot/queue/retry/:id", WhatsappBot.retryFailedJobs);
router.post("/whatsapp_bot/queue/retry-completed/:id/:jobId", WhatsappBot.retryCompletedJob);
router.post("/whatsapp_bot/queue/pause/:id", WhatsappBot.pauseQueue);
router.delete("/whatsapp_bot/queue/job/:id/:jobId", WhatsappBot.removeJob);
router.delete("/whatsapp_bot/queue/clear/:id", WhatsappBot.clearQueue);
router.post("/whatsapp_bot/create", WhatsappBot.createBroadcast);
router.put("/whatsapp_bot/update/:id", WhatsappBot.updateBot);
router.delete("/whatsapp_bot/delete/:id", WhatsappBot.deleteBot);
router.get("/whatsapp_bot/send_message/:id", WhatsappBot.sendMessageBot);

// PWA Notification
router.get("/pwa_notification/list", PwaNotification.getList);
router.post("/pwa_notification/create", PwaNotification.createBroadcast);
router.put("/pwa_notification/update/:id", PwaNotification.updateBroadcast);
router.delete("/pwa_notification/delete/:id", PwaNotification.deleteBroadcast);

router.get("/odp/list", OdpControl.getListODp);
router.post("/odp/create", OdpControl.createOdp);
router.put("/odp/update/:id", OdpControl.updateOdp);
router.put("/odp/update-location/:id", OdpControl.updateLocation);
router.delete("/odp/delete/:id", OdpControl.deleteOdp);

router.get("/region/list", regionControllers.getRegionList);
router.post("/region/create", regionControllers.createRegion);
router.put("/region/update/:id", regionControllers.updateRegion);
router.delete("/region/delete/:id", regionControllers.deleteRegion);

router.get("/voucher/list", Vouchers.voucherList);
router.post("/voucher/create", Vouchers.voucherCreate);
router.put("/voucher/update/:id", Vouchers.voucherUpdate);
router.delete("/voucher/delete/:id", Vouchers.voucherDelete);
router.get("/voucher/history_payment", Vouchers.historyTransaction);
router.get("/voucher/history_payment/:invoiceId", Vouchers.detailInvoice);
router.get("/voucher/resend_voucher/:id", Vouchers.sendVoucher);
router.post("/voucher/shop_update", Vouchers.shopUpdate);
router.get("/voucher/active_list", Vouchers.getVoucherActiveList);
router.get("/voucher/comment/:id", Vouchers.getVoucherComment);
router.post("/voucher/comment/hide", Vouchers.hideVoucherComment);
router.delete("/voucher/comment/delete/:id", Vouchers.deleteVoucherComment);
router.post("/voucher/comment/reply", Vouchers.replyVoucherComment);
router.get(
  "/voucher/active_list/:mikrotikId",
  Vouchers.getVoucherActiveByMikrotik,
);
router.get(
  "/voucher/summary/:mikrotikId",
  Vouchers.getVoucherSummaryByMikrotik,
);

// radius server
router.get("/radius/get", Radius.getRadius);
router.post("/radius/save", Radius.saveRadius);
router.get("/radius/logs", Radius.getRadiusLogs);

// user management
router.get("/user_management/list", UserManage.permissionList);
router.post("/user_management/create", UserManage.createUser);
router.put("/user_management/update/:id", UserManage.updateUser);
router.delete("/user_management/delete/:id", UserManage.deleteUsers);

// role management
router.get("/role/list", RoleManage.roleList);
router.get("/role/available", RoleManage.getAvailableRoles);
router.get("/role/detail/:id", RoleManage.roleDetail);
router.post("/role/create", RoleManage.createRole);
router.put("/role/update/:id", RoleManage.updateRole);
router.delete("/role/delete/:id", RoleManage.deleteRole);

// voucher reseller
router.get("/voucher_reseller/list", Reseller.voucherGroupList);
router.post("/voucher_reseller/create", Reseller.generateVoucher);
router.post("/voucher_reseller/approve/:id", Reseller.approveVoucher);
router.delete("/voucher_reseller/delete/:id", Reseller.deleteVoucherGroup);
router.put("/voucher_reseller/update/:id", Reseller.generateVoucher);
router.get("/voucher_reseller/account_list/:id", Reseller.voucherListData);
router.delete("/voucher_reseller/account_delete/:id", Reseller.deleteVoucher);
router.post("/voucher_reseller/account_delete_bulk", Reseller.deleteVoucherBulk);
router.get("/voucher_reseller/generate/:id", Reseller.saveToMikrotik);
router.get("/voucher_reseller/check_generate/:id", Reseller.checkVoucherGenerate);
router.post("/voucher_reseller/regenerate/:id", Reseller.regenerateVoucher);
router.get("/voucher_reseller/transaction", Reseller.resellerTransactionsList);
router.get("/voucher_reseller/transaction/:invoiceId", Reseller.detailInvoice);
router.get("/voucher_reseller/income", Reseller.getBalanceVoucher);
router.get("/voucher_reseller/income_reseller", Reseller.getIncomeReseller);

// Voucher Template
router.get("/voucher_template/list", VoucherTemplates.templateList);
router.get("/voucher_template/:id", VoucherTemplates.templateDetail);
router.post("/voucher_template/create", VoucherTemplates.templateCreate);
router.put("/voucher_template/update/:id", VoucherTemplates.templateUpdate);
router.delete("/voucher_template/delete/:id", VoucherTemplates.templateDelete);

// PDF Generation
router.post("/voucher/generate_pdf", PdfController.generateVoucherPdf);

// Journal
router.get("/chart_of_account", Journals.listCoa);
router.get("/journal/list", Journals.getJournal);
router.post("/journal/create", Journals.createJournal);
router.put("/journal/update/:id", Journals.updateJournal);
router.delete("/journal/delete/:id", Journals.deleteJournal);

// Chart Of Account
router.get("/chart_of_account/list", coaController.listCoa);
router.post("/chart_of_account/create", coaController.createCoa);
router.put("/chart_of_account/update/:id", coaController.updateCoa);
router.delete("/chart_of_account/delete/:id", coaController.deleteCoa);

// Genie ACS
router.get("/genieacs/list", AcsController.getListAcs);
router.post("/genieacs/device_mapping", AcsController.mappingRouterAcs);
router.get("/genieacs/device_list", AcsController.deviceList);
router.get("/genieacs/device_discovery", AcsController.syncAcsDevices);
router.get("/genieacs/refresh_parameters", AcsController.refreshAcsParameters);
router.get("/genieacs/device_detail/:serialNumber", AcsController.deviceDetail);
router.delete("/genieacs/device_delete/:id", AcsController.deleteDevice);
router.post(
  "/genieacs/device_edit_parameter/:id",
  AcsController.editParameterDevice,
);
router.get("/genieacs/get_config", AcsController.getConfig);
router.post("/genieacs/save_config", AcsController.saveConfig);
router.get("/genieacs/device_reboot/:id", AcsController.rebootDevices);
router.post("/genieacs/device_add_wan/:serialNumber", AcsController.addWanConnection);
router.get("/genieacs/detect_wan_params/:serialNumber", AcsController.detectWanParams);
router.get("/genieacs/member_avalable_list", AcsController.getMemberAvalilable);
router.post("/genieacs/ssid_visibility/:id", AcsController.saveSsidVisibility);

// Parameter Templates
router.get(
  "/genieacs/raw_parameters/:deviceId",
  AcsController.getRawParameters,
);
router.get(
  "/genieacs/parameter_templates",
  AcsController.getParameterTemplates,
);
router.post(
  "/genieacs/parameter_template",
  AcsController.createParameterTemplate,
);
router.put(
  "/genieacs/parameter_template/:id",
  AcsController.updateParameterTemplate,
);
router.delete(
  "/genieacs/parameter_template/:id",
  AcsController.deleteParameterTemplate,
);

// Report
router.post("/report/profit_loss", Reports.getProfitLoss);
router.post("/report/cash_flow", Reports.getCashFlow);
router.post("/report/cash_bank_mutation", Reports.getCashBankMutation);
router.post("/report/balance_sheet", Reports.getBalanceSheet);
router.post("/report/collector_recap", Reports.getCollectorRecap);
router.get("/buffer_logo", Settings.getBufferLogo);

router.get("/tax/list", TaxController.getTaxList);
router.post("/tax/create", TaxController.createTax);
router.put("/tax/update/:id", TaxController.updateTax);
router.delete("/tax/delete/:id", TaxController.deleteTax);

// Discount
router.get("/discount/list", DiscountController.getDiscountList);
router.get("/discount/active", DiscountController.getActiveDiscounts);
router.get("/discount/detail/:id", DiscountController.getDiscountDetail);
router.post("/discount/create", DiscountController.createDiscount);
router.put("/discount/update/:id", DiscountController.updateDiscount);
router.delete("/discount/delete/:id", DiscountController.deleteDiscount);

router.get("/monitoring/get", Monitoring.getMemberMonitoringConfig);
router.post("/monitoring/save", Monitoring.upsertMemberMonitoringConfig);

// Announcement
router.get("/announcement/latest", Announcement.getLatestAnnouncement);

// Custom Widgets
router.get("/custom_widget/available_models", CustomWidget.getAvailableModels);
router.get("/custom_widget/list", CustomWidget.getWidgetList);
router.get("/custom_widget/all_data", CustomWidget.getAllWidgetsData);
router.get("/custom_widget/data/:id", CustomWidget.getWidgetData);
router.post("/custom_widget/create", CustomWidget.createWidget);
router.put("/custom_widget/update/:id", CustomWidget.updateWidget);
router.put("/custom_widget/positions", CustomWidget.updateWidgetPositions);
router.delete("/custom_widget/delete/:id", CustomWidget.deleteWidget);

// Message Templates
router.get("/message_template/list", MessageTemplateController.getTemplateList);
router.get(
  "/message_template/detail/:id",
  MessageTemplateController.getTemplateDetail,
);
router.get(
  "/message_template/default/:type",
  MessageTemplateController.getDefaultTemplateByType,
);
router.get(
  "/message_template/variables",
  MessageTemplateController.getAvailableVariables,
);
router.post(
  "/message_template/create",
  MessageTemplateController.createTemplate,
);
router.put(
  "/message_template/update/:id",
  MessageTemplateController.updateTemplate,
);
router.put(
  "/message_template/set_default/:id",
  MessageTemplateController.setAsDefault,
);
router.delete(
  "/message_template/delete/:id",
  MessageTemplateController.deleteTemplate,
);
router.post(
  "/message_template/ai_generate",
  MessageTemplateController.aiGenerateTemplate,
);

// Support AI Ticketing
router.get("/support/chat", Support.getSupportChat);
router.post("/support/send", Support.sendSupportMessage);
router.post("/support/close", Support.closeSupportSession);

// OLT MONITORING
router.get("/olt/devices", Olt.listDevices);
router.post("/olt/create", Olt.createDevice);
router.put("/olt/update/:id", Olt.updateDevice);
router.delete("/olt/delete/:id", Olt.deleteDevice);
router.get("/olt/sync/:deviceId", Olt.syncOltInterfaces);
router.post("/olt/execute/:deviceId", Olt.executeCommands);
router.get("/olt/data/:deviceId", Olt.getOltData);
router.get("/olt/onus/:deviceId", Olt.getOltOnus);
router.post("/olt/onus/:deviceId", Olt.upsertOnus);
router.put("/olt/onus/map/:onuId", Olt.mapOnuToMember);
router.get("/olt/members/search", Olt.searchMembers);

// OLT SCRIPT LIBRARY
router.get("/olt/scripts", OltScript.listScripts);
router.post("/olt/scripts", OltScript.createScript);
router.put("/olt/scripts/:id", OltScript.updateScript);
router.delete("/olt/scripts/:id", OltScript.deleteScript);

// OLT WIDGETS (Card perangkat)
router.get("/olt/widgets/:deviceId", OltWidget.listWidgets);
router.post("/olt/widgets/:deviceId", OltWidget.createWidget);
router.put("/olt/widgets/:id", OltWidget.updateWidget);
router.delete("/olt/widgets/:id", OltWidget.deleteWidget);
router.put("/olt/widgets/reorder/:deviceId", OltWidget.reorderWidgets);

// INVENTORY
router.get("/inventory/item/list", Inventory.getItems);
router.get(
  "/inventory/item/available-stocks/:itemId",
  Inventory.getAvailableStocks,
);
router.post("/inventory/item/create", Inventory.createItem);
router.post("/inventory/item/stock-in", Inventory.stockIn);
router.put("/inventory/item/update/:id", Inventory.updateItem);
router.delete("/inventory/item/delete/:id", Inventory.deleteItem);
router.delete("/inventory/stock/delete/:id", Inventory.deleteStock);
router.get("/inventory/item/detail/:id", Inventory.getItemDetail);
router.get("/inventory/technician/list", Inventory.getTechnicianStock);
router.get("/inventory/stock/detail/:id", Inventory.getStockDetail);
router.post("/inventory/transfer", Inventory.transferItem);
router.post("/inventory/return", Inventory.returnItem);
router.post("/inventory/deploy", Inventory.deployStock);
router.get("/inventory/mutation/list", Inventory.getMutations);

// COLLECTOR
router.get("/collector/list_member", Collector.getCollectionList);
router.post("/collector/pay_on_site", Collector.collectPayment);
router.get("/collector/summary", Collector.getCollectorSummary);
router.get("/collector/vendor/summary", Collector.getVendorSummary);
router.get(
  "/collector/vendor/collector_summary",
  Collector.getVendorCollectorSummary,
);
router.get("/collector/vendor/collections", Collector.getVendorCollections);
router.post("/collector/vendor/verify", Collector.verifyCollection);
router.post("/collector/vendor/unverify", Collector.unverifyCollection);
router.get("/collector/history", Collector.getCollectorHistory);
router.post("/collector/submit_collection", Collector.submitCollection);
router.get("/global_search", SearchController.globalSearch);

// LIVE CHAT
// Tab Tugas (Task Management)
router.get("/live-chat/tasks", LiveChatController.getTaskConversations);
router.get("/live-chat/tasks/:taskId/messages", LiveChatController.getTaskMessages);
router.post("/live-chat/tasks/:taskId/send", LiveChatController.sendTaskMessage);
router.post("/live-chat/tasks/start", LiveChatController.startNewTask);
router.post("/live-chat/tasks/:taskId/transfer", LiveChatController.transferTask);
router.post("/live-chat/tasks/:taskId/mark-read", LiveChatController.markTaskRead);

// Tab WhatsApp
router.get("/live-chat/whatsapp/conversations", LiveChatController.getWhatsAppConversations);
router.get("/live-chat/whatsapp/:phone/messages", LiveChatController.getWhatsAppMessages);
router.post("/live-chat/whatsapp/send", LiveChatController.sendWhatsApp);
router.post("/live-chat/whatsapp/:phone/create-task", LiveChatController.createTaskFromWhatsApp);
router.get("/live-chat/whatsapp/devices", LiveChatController.getWhatsAppDevices);
router.post("/live-chat/whatsapp/:phone/mark-read", LiveChatController.markWhatsAppRead);

// Webhook (Public endpoint - no auth required)
router.post("/live-chat/webhook/whatsapp", LiveChatController.whatsappWebhook);

// BALANCE TOPUP
router.post("/topup", Settings.createBalanceTopup);
router.get("/topup/transactions", Settings.getTopupTransactions);
router.get("/deduction/transactions", Settings.getDeductionTransactions);

// Payment Confirmation
router.post("/payment/confirm_paid", Settings.confirmPaid);

export default router;
