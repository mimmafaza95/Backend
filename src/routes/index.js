import express from "express";
import routerMember from "./member.js";
import routeVendor from "./vendor.js";
import routerAdmin from "./admin.js";
import VoucherRoute from "./voucher.js";
import ResellerRoute from "./reseller.js";
import Auth from "./auth.js";
import { verifyToken } from "../middleware/verifyToken.js"
import { RoleVendor } from "../middleware/RoleVendor.js";
import { RoleMember } from "../middleware/RoleMember.js";
import { RoleAdmin } from "../middleware/RolesAdmin.js";
import { RoleReseller } from "../middleware/RoleReseller.js"
import {
     updateImageProfile,
     getNotification,
     readNotification,
     readALlNotification
} from "../controller/authentication.js";
import { getPaymentMethodList, getListVendor, getVoucherList, checkoutVoucher, updateSubs } from "../controller/index.js";
import * as Payments from "../controller/paymentController.js";
import ScheduleRoute from "./schedule.js";
import { getListPackages, getCheckoutStatus, getCompanyInfo } from "../controller/index.js";
import { paymentBilling, getListPaymentChannel } from "../controller/member/billingController.js";
import * as webHooks from "../controller/webhook.js";
import UserSubscribtion from "../models/UserSubscribtion.js";
import HistoryPayment from "../models/HistoryPayment.js";
import Vendor from "../models/Vendor.js";
import { encryptSession } from "../helper/HelperAll.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import { receiveDataQueues } from "../services/polling/receiveQueues.js";
import * as SnmpMonitor from "../controller/vendor/snmpMonitoring.js";

const router = express.Router();

router.get('/', (req, res) => {
     res.sendStatus(403);
})

router.use(VoucherRoute);
// Auth
router.use(Auth);
router.use('/schedule', ScheduleRoute)
// ADMIN
router.post('/member/billing/payment', paymentBilling);
router.get('/cek_payment_status', Payments.checkPaymentStatus);
router.get('/checkout_status', getCheckoutStatus)
router.get('/member/payment_method_list', getListPaymentChannel);
router.get('/activate_user', webHooks.activateUsers)
router.post('/receive_data_device', webHooks.receiveUpdateDevice)
router.use('/admin', RoleAdmin, routerAdmin)


// MEMBER
router.use('/member', RoleMember, routerMember);
router.use('/reseller', RoleReseller, ResellerRoute)
// VENDOR
router.use('/vendor', verifyToken, RoleVendor, routeVendor);
router.post('/update_image_profile', verifyToken, updateImageProfile);
router.get('/update_subs', updateSubs)

// OTHER
router.post('/payment/receive_notif', Payments.receiveNotif);

router.post('/payment/voucher_pay', Payments.paymentVoucer);
router.get('/package_vendor/list', getListPackages)

router.get('/notification', verifyToken, getNotification);
router.put('/notification/read/:id', verifyToken, readNotification);
router.post('/notification/read_all', verifyToken, readALlNotification);

router.get('/payment_method_list', getPaymentMethodList)


router.get('/vendor_list', getListVendor);
router.get('/account_list/:id', getVoucherList);
router.post('/voucher_checkout', checkoutVoucher);

router.get('/company_info/:id', getCompanyInfo)

router.post('/subs', async (req, res) => {
     try {
          console.log(req.body, 'ini masuk nih gaes')

          return res.json({
               success: true,
               data: req.body
          })
     } catch (error) {
          console.log(error)
          return res.json({
               success: false,
               message: error.toString()
          })
     }
})

router.post('/monitoring_receive', receiveDataQueues)

router.get('/update_encrypt_session', async (req, res) => {
     try {

          const vendorList = await Vendor.findAll({
               include: {
                    model: VendorMikrotik,
                    attributes: ['id', 'userId']
               }
          })

          for (let i = 0; i < vendorList.length; i++) {
               const item = vendorList[i]
               if (item.vendor_mikrotik) {
                    let dataSession = encryptSession(JSON.stringify({
                         userId: item.vendor_mikrotik.userId,
                         vendorId: item.id,
                         mikrotikId: item.vendor_mikrotik.id,
                         companyInformationId: item.companyInformationId
                    }))
                    await Vendor.update({
                         sessionToken: dataSession
                    }, {
                         where: {
                              id: item.id
                         }
                    })
               }
          }

          return res.json({
               success: true
          })
     } catch (error) {
          return res.json({
               success: false,
               message: error.toString()
          })
     }
})

router.post('/user_subscribe', async (req, res) => {
     try {
          const { subscription, userId, type } = req.body;
          const getFcm = await UserSubscribtion.findOne({
               where: {
                    fcm: JSON.stringify(subscription),
                    type
               }
          })

          if (userId) {
               if (!getFcm) {
                    await UserSubscribtion.create({
                         userId: Number(userId),
                         fcm: typeof subscription == 'string' ? subscription : JSON.stringify(subscription),
                         fcmAuth: subscription?.['keys']?.['auth'] || null,
                         type
                    })
               } else {
                    await UserSubscribtion.update({
                         userId: Number(userId),
                         fcm: typeof subscription == 'string' ? subscription : JSON.stringify(subscription),
                         fcmAuth: subscription?.['keys']?.['auth'] || null,
                         type
                    }, { where: { id: getFcm.id } })
               }
          }
          console.log('New Subscription:', userId, subscription);
          res.status(201).json({
               success: true
          });

     } catch (error) {
          return res.json({
               success: false,
               message: error.toString()
          })
     }
});

router.get('/update_total_amount', async (req, res) => {
     try {
          const getHistory = await HistoryPayment.findAll()

          for (let i = 0; i < getHistory.length; i++) {
               const element = getHistory[i];
               if (!element.totalAmount) {
                    await HistoryPayment.update({
                         totalAmount: element.amount
                    }, {
                         where: {
                              id: element.id
                         }
                    })
               }
          }

          return res.json({
               success: true
          })
     } catch (error) {
          return res.json({
               success: false,
               message: error.toString()
          })
     }
})

router.get('/start/polling', SnmpMonitor.startMonitor);
router.get('/monitor_device',SnmpMonitor.getDevice)
router.get('/get_device', async (req, res) => {
     const data = await Mikrotik.findAll()
     return res.json({
          success: true,
          data
     })
})

export default router;