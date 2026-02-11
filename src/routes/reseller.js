import express from "express";
import * as VoucherPackage from "../controller/reseller/voucherPackage.js";
import * as VoucherController from "../controller/reseller/voucherController.js";
import * as ProfileController from "../controller/reseller/ProfileController.js";
import * as DashoardController from "../controller/reseller/dashboardController.js";
import * as PdfController from "../controller/reseller/pdfController.js";
const router = express.Router();

router.post("/dashboard/summary", DashoardController.summaryDashboard);
router.post("/dashboard/chart", DashoardController.chartDashboard);
router.get(
  "/dashboard/voucher_active_list",
  DashoardController.voucerActiveList,
);
router.get("/dashboard/best_seller", DashoardController.bestSellerDashboard);

router.post("/voucher/generate_pdf", PdfController.generateVoucherPdf);

router.get("/buy_voucher/list", VoucherController.voucherGroupList);
router.get("/buy_voucher/voucher_list/:id", VoucherController.voucherListData);
router.post("/buy_voucher/create", VoucherController.generateVoucher);
router.delete("/buy_voucher/delete/:id", VoucherController.deleteVoucherGroup);
router.get("/voucher_package/list", VoucherPackage.getPackageList);
router.get("/buy_voucher/transaction", VoucherController.VoucherTransaction);
router.get(
  "/buy_voucher/transaction/:invoiceId",
  VoucherController.detailInvoice,
);
router.post("/buy_voucher/generate_payment", VoucherController.createPayment);
router.post("/buy_voucher/top_up", VoucherController.topUpBalance);
router.get("/topup/history", VoucherController.topUpHistory);
router.post("/topup/re-pay", VoucherController.rePayTopUp);

router.post("/setting/update_profile", ProfileController.updateProfile);
router.post("/setting/update_password", ProfileController.updatePassword);
router.get("/setting/buffer_logo", ProfileController.getBufferLogo);
export default router;
