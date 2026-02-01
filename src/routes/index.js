import express from "express";
import routerMember from "./member.js";
import routeVendor from "./vendor.js";
import routerAdmin from "./admin.js";
import VoucherRoute from "./voucher.js";
import ResellerRoute from "./reseller.js";
import Auth from "./auth.js";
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
} from "../controller/member/billingController.js";
import * as webHooks from "../controller/webhook.js";
import UserSubscribtion from "../models/UserSubscribtion.js";
import { receiveDataQueues } from "../services/polling/receiveQueues.js";
import * as SnmpMonitor from "../controller/vendor/snmpMonitoring.js";
import Users from "../models/Users.js";
import { listPermission } from "../config/listPermission.js";
import UserPermissions from "../models/UserPermissions.js";
import { Op } from "sequelize";
import SocketIo from "../helper/Socket-io.js";
import { sendNotifUser } from "../helper/WebPush.js";
import Member from "../models/Member.js";
import HistoryPayment from "../models/HistoryPayment.js";
import * as AiInstructions from "../controller/admin/aiInstructionController.js";
import VendorBilling from "../models/VendorBilling.js";
import Vendor from "../models/Vendor.js";
import { DateTime } from "luxon";

const router = express.Router();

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
router.get("/seo/payment", Payments.seoPaymentPage);
router.get("/checkout_status", getCheckoutStatus);
router.get("/member/payment_method_list", getListPaymentChannel);
router.get("/activate_user", webHooks.activateUsers);
router.post("/receive_data_device", webHooks.receiveUpdateDevice);
router.use("/admin", RoleAdmin, routerAdmin);

// MEMBER
router.use("/member", RoleMember, routerMember);
router.use("/reseller", RoleReseller, ResellerRoute);
// VENDOR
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

router.get("/payment_method_list", getPaymentMethodList);

router.get("/vendor_list", getListVendor);
router.get("/account_list/:id", getVoucherList);
router.post("/voucher_checkout", checkoutVoucher);

router.get("/company_info/:id", getCompanyInfo);
router.get("/company_list", getListCompanySubs);

router.post("/subs", async (req, res) => {
  try {
    console.log(req.body, "ini masuk nih gaes");

    return res.json({
      success: true,
      data: req.body,
    });
  } catch (error) {
    console.log(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
});

router.post("/monitoring_receive", receiveDataQueues);

router.get("/update_billing", async (req, res) => {
  try {
    const getBilling = await VendorBilling.findAll({
      attributes: ["id", "billingDate", "numberOfDaySuspend", "userId"],
    });

    res.json({
      success: true,
    });

    for (let i = 0; i < getBilling.length; i++) {
      const element = getBilling[i];
      const getVendor = await Vendor.findAll({
        where: {
          userId: element.userId,
        },
        attributes: ["id"],
      });

      for (let k = 0; k < getVendor.length; k++) {
        const elements = getVendor[k];
        const getMemberNull = await Member.findAll({
          where: {
            billingDate: null,
          },
        });
      }

      await Member.update(
        {
          dueDateInterval: element.numberOfDaySuspend || 0,
          isolirInterval: 0,
        },
        {
          where: {
            vendorId: {
              [Op.in]: getVendor.map((item) => item.id),
            },
          },
        },
      );
    }
  } catch (error) {
    return res.json({
      success: false,
      error: error.toString(),
    });
  }
});

router.get("/update_approve", async (req, res) => {
  try {
    const getHistoryPayment = await HistoryPayment.findAll({
      where: {
        status: "SUCCESS",
        approveDate: null,
      },
    });

    for (let i = 0; i < getHistoryPayment.length; i++) {
      const element = getHistoryPayment[i];
      await HistoryPayment.update(
        {
          approveDate: DateTime.fromJSDate(element.updatedAt)
            .setZone("Asia/Jakarta")
            .toFormat("yyyy-MM-dd HH:mm:ss"),
        },
        {
          where: {
            id: element.id,
          },
        },
      );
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

router.get("/test_payment", async (req, res) => {
  try {
    const userId = req.query.userId;

    if (!userId) {
      return res.json({
        success: false,
        message: "User ID is required",
      });
    }

    const dataHistory = await HistoryPayment.findOne({
      include: [
        {
          model: Member,
          attributes: ["id", "customerCode"],
          where: {
            userId: Number(userId),
          },
          required: true,
        },
      ],
      order: [["createdAt", "DESC"]],
    });

    // const messageMember = {
    //   icon: "success",
    //   title: `Pembayaran Diterima`,
    //   message: `Pembayaran ${dataHistory.invoiceId} berhasil diterima.`,
    //   type: "notif",
    //   notifType: "payment",
    //   store: [],
    //   data: dataHistory
    // };

    // await sendNotifUser([Number(userId)], messageMember);

    SocketIo.emit(`member_payment_${dataHistory?.memberId}`, dataHistory);

    return res.json({
      success: true,
      data: dataHistory,
    });
  } catch (error) {
    console.log(error);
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
    console.log("New Subscription:", userId, subscription);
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

export default router;
