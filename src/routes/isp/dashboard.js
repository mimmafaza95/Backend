import express from "express";
import { getDashboardAnalytics, getDashboardSummary } from "../../controller/isp/dashboardController.js";
import { getResourceMikrotik, ActivityList } from "../../controller/vendor/dashboardController.js";
import * as HistoryPayments from "../../controller/vendor/historyPayment.js";
import * as MemberDashboard from "../../controller/vendor/memberDashboardController.js";
import * as MemberMonitoring from "../../controller/vendor/memberMonitoring.js";
import * as MemberAlertConfig from "../../controller/vendor/memberAlertConfigController.js";
import * as CustomWidget from "../../controller/vendor/customWidgetController.js";

const router = express.Router();

router.get("/dashboard/analytics", getDashboardAnalytics);
router.get("/dashboard/summary", getDashboardSummary);
router.get("/dashboard/resource_mikrotik", getResourceMikrotik);

// Log aktivitas akun (reuse controller vendor — alur sama platform /vendor/log_activity/list)
router.get("/log_activity/list", ActivityList);

// Custom widget dashboard (reuse controller vendor — alur sama platform /vendor/custom_widget/*)
router.get("/custom_widget/available_models", CustomWidget.getAvailableModels);
router.get("/custom_widget/list", CustomWidget.getWidgetList);
router.get("/custom_widget/all_data", CustomWidget.getAllWidgetsData);
router.get("/custom_widget/data/:id", CustomWidget.getWidgetData);
router.post("/custom_widget/create", CustomWidget.createWidget);
router.put("/custom_widget/update/:id", CustomWidget.updateWidget);
router.put("/custom_widget/positions", CustomWidget.updateWidgetPositions);
router.delete("/custom_widget/delete/:id", CustomWidget.deleteWidget);

// Layout widget dashboard per akun (tersimpan di DB, bukan localStorage)
router.get("/dashboard_widgets/layout", CustomWidget.getDashboardWidgetLayout);
router.put("/dashboard_widgets/layout", CustomWidget.saveDashboardWidgetLayout);

// Riwayat transaksi / pembayaran (reuse controller/vendor/historyPayment.js)
router.get("/history_payment/list", HistoryPayments.getHistoryPayment);
router.get("/history_payment/list_by_member/:memberId", HistoryPayments.getHistoryPaymentByMember);
router.get("/history_payment/detail/:invoiceId", HistoryPayments.detailInvoice);
router.get("/history_payment/payment_method_filter", HistoryPayments.getPaymentMethodFilter);
router.get("/history_payment/user_list_filter", HistoryPayments.getUserListFilter);
router.get("/history_payment/get_history_balance", HistoryPayments.getHistoryBalance);
router.get("/history_payment/pending_settlement_summary", HistoryPayments.pendingSettlementSummary);
router.post("/history_payment/create", HistoryPayments.createInvoice);
router.put("/history_payment/update/:id", HistoryPayments.updateInvoice);
router.post("/history_payment/approve/:id", HistoryPayments.approvePayment);
router.post("/history_payment/approve_multiple", HistoryPayments.approveMultipleInvoice);
router.delete("/history_payment/delete/:id", HistoryPayments.deleteInvoice);
router.post("/history_payment/delete_multiple", HistoryPayments.deleteMultipleInvoice);
router.post("/history_payment/send_message_customer", HistoryPayments.sendWhatsappCustomer);
router.post("/history_payment/send_billing_message", HistoryPayments.sendBillingMessage);

// Monitoring & dashboard pelanggan
router.get("/monitoring/get", MemberMonitoring.getMemberMonitoringConfig);
router.post("/monitoring/save", MemberMonitoring.upsertMemberMonitoringConfig);
router.post("/monitoring/test_session_toast", MemberMonitoring.testSessionToast);
router.get("/member/dashboard/summary", MemberDashboard.getDashboardSummary);
router.get("/member/dashboard/charts", MemberDashboard.getDashboardCharts);
router.get("/member/dashboard/top_bandwidth_usage", MemberDashboard.getTopMemberUsage);
router.get("/member/dashboard/alert_logs", MemberDashboard.getMemberAlertLogs);
router.get("/member/alert_config/list", MemberAlertConfig.getMemberAlertConfigs);
router.get("/member/alert_config/detail/:id", MemberAlertConfig.getMemberAlertConfigById);
router.post("/member/alert_config/create", MemberAlertConfig.createMemberAlertConfig);
router.put("/member/alert_config/update/:id", MemberAlertConfig.updateMemberAlertConfig);
router.delete("/member/alert_config/delete/:id", MemberAlertConfig.deleteMemberAlertConfig);

export default router;
