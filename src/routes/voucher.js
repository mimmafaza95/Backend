import express from "express";
import * as Vouchers from "../controller/vendor/voucherController.js";
const router = express.Router()


router.get('/voucher/comment/list/:id', Vouchers.getListVoucherComment);
router.get('/voucher/comment/get/:id',Vouchers.getCommentVoucher);
router.post('/voucher/comment/send',Vouchers.sendVoucherComment);


export default router;