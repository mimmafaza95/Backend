import * as Sentry from "@sentry/node";
import Users from "../../models/Users.js";
import { Op, Sequelize, fn, col } from "sequelize";
import WhatsappModule from "../../models/WhatsappModule.js";
import OnlineUsers from "../../helper/UserOnline.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Vendor from "../../models/Vendor.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";

export const summaryCard = async (req, res) => {
  try {
    let userList = await OnlineUsers.getListUser();
    const whatsappOnline = await WhatsappModule.findAndCountAll({
      where: {
        status: 1,
      },
      include: [
        {
          model: Users,
        },
      ],
    });

    const getRekening = await Vendor.findAll({
      where: {
        balance: {
          [Op.gt]: 0,
        },
      },
      include: {
        model: Users,
        required: false,
        attributes: ["id", "name", "email", "imageProfile"],
      },
    });

    let whereSales = {
      where: {
        status: "SUCCESS",
        paymentType: "payment_package",
        [Op.and]: [
          Sequelize.where(
            fn("MONTH", col("createdAt")),
            new Date().getMonth() + 1,
          ),
          Sequelize.where(
            fn("YEAR", col("createdAt")),
            new Date().getFullYear(),
          ),
        ],
      },
    };

    const getSales = await BussinessHistoryPayment.findOne({
      attributes: [
        [Sequelize.fn("SUM", Sequelize.literal("amount")), "totalSales"],
      ],
      ...whereSales,
      raw: true,
    });

    const countSales = await BussinessHistoryPayment.count({
      ...whereSales,
      raw: true,
    });

    const countTransVoucherOnline = await HistoryPayment.count({
      where: {
        status: "SUCCESS",
        paymentType: "purchase_voucher",
        [Op.and]: [
          Sequelize.where(
            fn("MONTH", col("createdAt")),
            new Date().getMonth() + 1,
          ),
          Sequelize.where(
            fn("YEAR", col("createdAt")),
            new Date().getFullYear(),
          ),
        ],
      },
    });

    const sumVoucherOnline = await HistoryPayment.findOne({
      attributes: [
        [Sequelize.fn("SUM", Sequelize.literal("adminFee")), "totalSales"],
      ],
      where: {
        status: "SUCCESS",
        paymentType: "purchase_voucher",
        [Op.and]: [
          Sequelize.where(
            fn("MONTH", col("createdAt")),
            new Date().getMonth() + 1,
          ),
          Sequelize.where(
            fn("YEAR", col("createdAt")),
            new Date().getFullYear(),
          ),
        ],
      },
      raw: true,
    });

    const currentMonthYear = new Date().toLocaleDateString("en-CA").slice(0, 7); // YYYY-MM in local time

    const pendingSettlement = await HistoryPayment.sum("totalAmount", {
      where: {
        status: "SUCCESS",
        isSettled: false,
        approveBy: "system",
        paymentType: "payment_subscription",
      },
    });

    const pendingSettlementCount = await HistoryPayment.count({
      where: {
        status: "SUCCESS",
        isSettled: false,
        approveBy: "system",
        paymentType: "payment_subscription",
      },
    });

    const successSystemApproved = await HistoryPayment.sum("totalAmount", {
      where: {
        status: "SUCCESS",
        approveBy: "system",
        monthYear: currentMonthYear,
      },
    });

    const successSystemApprovedCount = await HistoryPayment.count({
      where: {
        status: "SUCCESS",
        approveBy: "system",
        monthYear: currentMonthYear,
      },
    });

    return res.json({
      success: true,
      data: userList,
      whatsappOnline,
      rekening: getRekening,
      countTransVoucherOnline,
      getSales,
      countSales,
      sumVoucherOnline: sumVoucherOnline.totalSales,
      pendingSettlement: {
        amount: pendingSettlement || 0,
        count: pendingSettlementCount || 0,
      },
      successSystemApproved: {
        amount: successSystemApproved || 0,
        count: successSystemApprovedCount || 0,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};
