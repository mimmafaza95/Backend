import HistoryPayment from "../../models/HistoryPayment.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import { Op } from "sequelize";
import * as Sentry from "@sentry/node";

export const getHistoryPayment = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = "", status, settled } = req.query;

    let whereCondition = {
    };

    if (settled !== undefined) {
      whereCondition.isSettled = settled === "true";
      if(settled == 'false'){
        whereCondition.approveBy = "system"
      }
      whereCondition.paymentType = {
        [Op.in]: ["payment_subscription"]
      }
    }

    if (search) {
      whereCondition[Op.or] = [
        { userId: { [Op.like]: `%${search}%` } },
        { name: { [Op.like]: `%${search}%` } },
        { invoiceId: { [Op.like]: `%${search}%` } },
      ];
    }

    if (status) {
      whereCondition["status"] = status;
    }

    const history = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    const pendingSettlement = await HistoryPayment.sum("amount", {
      where: {
        status: "SUCCESS",
        isSettled: false,
        approveBy: "system",
        paymentType: "payment_subscription"
      },
    });

    const pendingSettlementCount = await HistoryPayment.count({
      where: {
        status: "SUCCESS",
        approveBy: "system",
        isSettled: false,
        paymentType: "payment_subscription"
      },
    });

    const currentMonthYear = new Date().toLocaleDateString('en-CA').slice(0, 7); // YYYY-MM in local time

    const successSystemApproved = await HistoryPayment.sum("amount", {
      where: {
        status: "SUCCESS",
        approveBy: "system",
        monthYear: currentMonthYear
      },
    });

    const successSystemApprovedCount = await HistoryPayment.count({
      where: {
        status: "SUCCESS",
        approveBy: "system",
        monthYear: currentMonthYear
      },
    });

    // Tambahkan data rekening untuk setiap history
    for (let i = 0; i < history.rows.length; i++) {
      const item = history.rows[i];
      if (item.paymentType == "withdraw") {
        const getRekening = await RekeningVendor.findOne({
          where: {
            userId: item.userId,
          },
        });

        if (getRekening) {
          item.dataValues["rekening"] = getRekening;
        }
      }
    }

    return res.json({
      success: true,
      data: {
        ...history,
        pendingSettlement: {
          amount: pendingSettlement || 0,
          count: pendingSettlementCount || 0,
        },
        successSystemApproved: {
          amount: successSystemApproved || 0,
          count: successSystemApprovedCount || 0,
        },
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
