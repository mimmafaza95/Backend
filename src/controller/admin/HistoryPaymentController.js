import HistoryPayment from "../../models/HistoryPayment.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import Vendor from "../../models/Vendor.js";
import { Op, fn, col, literal } from "sequelize";
import * as Sentry from "@sentry/node";

const computeNetToVendor = (payment, rekening) => {
  if (!rekening || rekening.vendorPaymentType !== "default") {
    return parseFloat(payment.totalAmount || 0);
  }
  let net = parseFloat(payment.totalAmount || 0);
  let gatewayFee = parseFloat(payment.gatewayFee || 0);
  const feePolicy = rekening.feePolicy || "full";
  if (feePolicy === "subsidi") {
    const cap = parseFloat(rekening.customerAdminFee || 0);
    net -= Math.max(0, gatewayFee - cap);
  } else if (feePolicy === "free") {
    net -= gatewayFee;
  }
  return Math.max(0, net);
};

export const getHistoryPayment = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = "", status, settled } = req.query;

    let whereCondition = {};

    if (settled !== undefined) {
      whereCondition.isSettled = settled === "true";
      whereCondition.approveBy = "system";
      whereCondition.paymentType = {
        [Op.in]: ["payment_subscription"],
      };
    }

    if (search) {
      whereCondition[Op.or] = [
        { userId: { [Op.like]: `%${search}%` } },
        { name: { [Op.like]: `%${search}%` } },
        { invoiceId: { [Op.like]: `%${search}%` } },
        { "$vendor.name$": { [Op.like]: `%${search}%` } },
      ];
    }

    if (status) {
      whereCondition["status"] = status;
    }

    const includeVendor = settled !== undefined;

    const history = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      include: includeVendor
        ? [
            {
              model: Vendor,
              attributes: ["id", "name", "vendorCode", "balance", "balance_pending", "userId"],
              required: false,
            },
          ]
        : [],
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
      ...(includeVendor && { subQuery: false }),
    });

    // Attach rekening + compute netToVendor for pending page
    if (settled !== undefined) {
      // Batch fetch all rekening to avoid N+1
      const vendorIds = history.rows.map(item => item.vendor?.userId).filter(Boolean);
      const allRekenings = await RekeningVendor.findAll({
        where: { userId: { [Op.in]: vendorIds } },
        raw: true,
      });
      const rekeningMap = new Map(allRekenings.map(r => [r.userId, r]));

      for (let i = 0; i < history.rows.length; i++) {
        const item = history.rows[i];
        const vendor = item.vendor;
        if (vendor) {
          const rekening = rekeningMap.get(vendor.userId) || null;
          if (rekening) {
            item.dataValues["rekening"] = rekening;
            item.dataValues["feePolicy"] = rekening.feePolicy || "full";
            item.dataValues["customerAdminFee"] = rekening.customerAdminFee || 0;
            item.dataValues["netToVendor"] = computeNetToVendor(item, rekening);
          } else {
            item.dataValues["feePolicy"] = "full";
            item.dataValues["customerAdminFee"] = 0;
            item.dataValues["netToVendor"] = parseFloat(item.totalAmount || 0);
          }
        }
      }
    }

    // Summary: pending settlement (gunakan totalAmount bukan amount)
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
        approveBy: "system",
        isSettled: false,
        paymentType: "payment_subscription",
      },
    });

    // Summary: pending net to vendor (berdasarkan fee policy)
    let pendingNetToVendor = 0;
    if (settled !== undefined) {
      const pendingPayments = await HistoryPayment.findAll({
        where: {
          status: "SUCCESS",
          isSettled: false,
          approveBy: "system",
          paymentType: "payment_subscription",
        },
        include: [
          {
            model: Vendor,
            attributes: ["id", "userId"],
            required: true,
          },
        ],
        raw: true,
        nest: true,
      });

      // Batch fetch all rekening to avoid N+1
      const vendorUserIds = [...new Set(pendingPayments.map(p => p.vendor?.userId).filter(Boolean))];
      const rekenings = await RekeningVendor.findAll({
        where: { userId: { [Op.in]: vendorUserIds } },
        raw: true,
      });
      const rekeningMap = new Map(rekenings.map(r => [r.userId, r]));

      for (const p of pendingPayments) {
        const rekening = rekeningMap.get(p.vendor?.userId) || null;
        pendingNetToVendor += computeNetToVendor(p, rekening);
      }
    }

    // Summary: pending breakdown by fee policy
    const pendingByFeePolicy = { full: { amount: 0, count: 0 }, subsidi: { amount: 0, count: 0 }, free: { amount: 0, count: 0 } };
    if (settled !== undefined) {
      for (const p of (history.rows || [])) {
        const fp = p.dataValues.feePolicy || "full";
        const net = p.dataValues.netToVendor || 0;
        if (pendingByFeePolicy[fp]) {
          pendingByFeePolicy[fp].amount += net;
          pendingByFeePolicy[fp].count += 1;
        }
      }
    }

    const currentMonthYear = new Date().toLocaleDateString("en-CA").slice(0, 7);

    const successSystemApproved = await HistoryPayment.sum("amount", {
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
      data: {
        ...history,
        pendingSettlement: {
          amount: pendingSettlement || 0,
          count: pendingSettlementCount || 0,
        },
        pendingNetToVendor: Math.round(pendingNetToVendor),
        pendingByFeePolicy,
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
