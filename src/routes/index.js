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
import { getPaymentMethodList, getListVendor, getVoucherList, checkoutVoucher } from "../controller/index.js";
import * as Payments from "../controller/paymentController.js";
import ScheduleRoute from "./schedule.js";
import { getListPackages, getCheckoutStatus, updateScript } from "../controller/index.js";
import { paymentBilling, getListPaymentChannel } from "../controller/member/billingController.js";
import * as webHooks from "../controller/webhook.js";
import UserSubscribtion from "../models/UserSubscribtion.js";
const router = express.Router();
import VendorPackage from "../models/VendorPackage.js";
import Vendor from "../models/Vendor.js";
import MappingProfile from "../models/MappingProfile.js";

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
// router.get('/update_script',updateScript);
// MEMBER
router.use('/member', RoleMember, routerMember);
router.use('/reseller', RoleReseller, ResellerRoute)
// VENDOR
router.use('/vendor', verifyToken, RoleVendor, routeVendor);
router.post('/update_image_profile', verifyToken, updateImageProfile);
// router.put('/vendor/mikrotik/set_active/:id', verifyToken, chageActive);


// OTHER
router.post('/payment/receive_notif', Payments.receiveNotif);

router.post('/payment/voucher_pay', Payments.paymentVoucer);
router.get('/package_vendor/list', getListPackages)

router.get('/notification', verifyToken, getNotification);
router.put('/notification/read/:id', verifyToken, readNotification);
router.post('/notification/read_all', verifyToken, readALlNotification);

router.get('/payment_method_list', getPaymentMethodList)

// router.get('/test_client', verifyToken, testRouterClient);
router.get('/vendor_list', getListVendor);
router.get('/account_list/:id', getVoucherList);
router.post('/voucher_checkout', checkoutVoucher);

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

router.post('/user_subscribe', async (req, res) => {
     try {
          const { subscription , userId , type} = req.body;
          const getDcm = await UserSubscribtion.findOne({
               where: {
                    userId: Number(req.body.userId),
                    fcm: JSON.stringify(subscription)
               }
          })
          console.log(req.body)
          if(userId){
               if (!getDcm) {
                    await UserSubscribtion.create({
                         userId: Number(req.body.userId),
                         fcm: JSON.stringify(subscription),
                         fcmAuth: subscription['keys']['auth'],
                         type
                    })
               } else {
                    await UserSubscribtion.update({
                         userId: Number(req.body.userId),
                         fcm: JSON.stringify(subscription),
                         fcmAuth: subscription['keys']['auth'],
                         type
                    }, { where: { id: getDcm.id } })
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


router.get('/update_package', async (req, res) => {
     try {
          const getPackage = await VendorPackage.findAll({
               include: {
                    model: Vendor,
                    attributes: ['companyInformationId', 'vendorMikrotikId']
               }
          })
          // return res.json(getPackage)
          for (let i = 0; i < getPackage.length; i++) {
               const element = getPackage[i];
               if (!element.vendorId) {
                    await VendorPackage.destroy({
                         where: {
                              id: element.id
                         }
                    })
               } else {
                    await VendorPackage.update({
                         companyInformationId: element.vendor.companyInformationId
                    }, {
                         where: {
                              id: element.id
                         }
                    })
               }

               const getMapping = await MappingProfile.findAll({
                    where: {
                         vendorPackageId: element.id
                    }
               })

               if (getMapping.length == 0 && element.vendor?.['vendorMikrotikId']) {
                    let dataCreate = {
                         profile: element.profile,
                         profileId: element.profileId,
                         vendorMikrotikId: element.vendor.vendorMikrotikId,
                         vendorPackageId: element.id
                    }

                    await MappingProfile.create(dataCreate)
               }
          }

          return res.json({
               success: true,
               message: 'berhasil di ubah'
          })
     } catch (error) {
          console.log(error)
          return res.json({
               success: false,
               message: error.toString()
          })
     }
})

export default router;