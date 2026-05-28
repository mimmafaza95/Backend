import { Op, Sequelize } from "sequelize";
import db from "../../config/database.js";
import Users from "../../models/Users.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Member from "../../models/Member.js";
import Vendor from "../../models/Vendor.js";
import HistoryPayment from "../../models/HistoryPayment.js";

export const getDashboardAnalytics = async (req, res) => {
  try {
    const ispId = req.userId;

    const totalMitra = await CompanyInformation.count({ where: { ispId } });

    const vendorIds = await CompanyInformation.findAll({
      where: { ispId },
      attributes: ["userId"],
      raw: true,
    });
    const ids = vendorIds.map((v) => v.userId).filter(Boolean);

    const totalMembers = ids.length
      ? await Member.count({
          include: {
            model: Vendor,
            where: { userId: { [Op.in]: ids } },
            required: true,
          },
        })
      : 0;

    const totalRevenue = ids.length
      ? await HistoryPayment.sum("total_amount", {
          where: {
            status: "SUCCESS",
            "$vendor.userId$": { [Op.in]: ids },
          },
          include: {
            model: Vendor,
            attributes: [],
            required: true,
          },
        })
      : 0;

    const recentTransactions = ids.length
      ? await HistoryPayment.findAll({
          attributes: ["id", "invoiceNo", "total_amount", "status", "createdAt"],
          where: {
            status: "SUCCESS",
            "$vendor.userId$": { [Op.in]: ids },
          },
          include: {
            model: Vendor,
            attributes: ["name"],
            required: true,
          },
          order: [["createdAt", "DESC"]],
          limit: 10,
          raw: true,
          nest: true,
        })
      : [];

    const topCompanies = await CompanyInformation.findAll({
      where: { ispId },
      attributes: ["id", "name", "vendorCode"],
      raw: true,
    });

    return res.json({
      success: true,
      data: {
        summary: {
          totalCompanies: totalMitra,
          totalVendors: totalMitra,
          totalMembers,
          activeSubscriptions: totalMitra,
          totalRevenue: totalRevenue || 0,
        },
        recentTransactions,
        rankings: { topCompaniesByMembers: topCompanies },
      },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};
