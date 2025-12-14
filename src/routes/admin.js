import express from "express";
import * as paymentMethods from "../controller/admin/paymentMethod.js";
import * as packageses from "../controller/admin/packageController.js";
import * as Vendors from "../controller/admin/vendorController.js";
import * as Coas from "../controller/admin/coaController.js";
import * as WaController from "../controller/admin/whatsappController.js";
import * as dashboards from "../controller/admin/dashboardController.js";
import * as Paymets from "../controller/admin/paymentController.js";
import * as VoucherController from "../controller/admin/voucherOnline.js";
import * as Vouchers from "../controller/vendor/voucherController.js"
import * as LogController from "../controller/admin/LogActivityController.js";
import * as Payments from "../controller/admin/HistoryPaymentController.js";
import * as TaxController from "../controller/admin/taxController.js"

const router = express.Router();

router.get('/dashboard_summary',dashboards.summaryCard);
router.get('/payment_method/list',paymentMethods.getPaymentMethodList);
router.post('/payment_method/create',paymentMethods.createPaymentMethod);

router.get('/package/list',packageses.getListPackage);
router.post('/package/create',packageses.createPackage);
router.put('/package/update/:id',packageses.updatePackage);

router.get('/vendor/list', Vendors.listVendor)
router.get('/vendor/detail/:id', Vendors.vendorDetail)
router.put('/vendor/update_profile/:id',Vendors.updateVendorProfile)
router.put('/vendor/update_package/:id',Vendors.updatePackageVendor)
router.put('/vendor/update_permission/:id',Vendors.updatePermissions)
router.delete('/vendor/delete/:id', Vendors.deleteUser);

router.get('/coa/list',Coas.listCoa);
router.post('/coa/create',Coas.createCoa);
router.put('/coa/update/:id',Coas.updateCoaList);
router.delete('/coa/delete/:id',Coas.deleteCoas);

router.get('/whatsapp/get_status', WaController.getStatusDevice);
router.get('/whatsapp/start/:id', WaController.startWhatsapp);
router.post('/whatsapp/send_message',WaController.sendMessage);
router.post('/whatsapp/send_message_follow_up',WaController.sendMessageFollowUp);


router.get('/history_payment/withdraw/list',Paymets.requesetWithdraw)
router.put('/history_payment/withdraw/approve/:id',Paymets.approveRequest)
router.get('/history_payment/list', Payments.getHistoryPayment)

router.get('/voucher_online/list',VoucherController.voucherShopList)
router.get('/voucher_online/transaction/:id',VoucherController.historyPaymentVoucher)
router.get('/voucher/resend_voucher/:id',Vouchers.sendVoucher);

router.get('/log_activity',LogController.getLogActivity)
router.post('/log_activity/delete',LogController.deleteLog)

router.get('/tax/list', TaxController.getTaxList);
router.post('/tax/create',TaxController.createTax);
router.put('/tax/update/:id',TaxController.updateTax);
router.delete('/tax/delete/:id',TaxController.deleteTax);



// router.get()
export default router;