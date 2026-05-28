import { Op } from "sequelize";
import CompanyInformation from "../../models/CompanyInformation.js";
import Vendor from "../../models/Vendor.js";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Users from "../../models/Users.js";

export const getMitraList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20 } = req.query;
    const offset = (page - 1) * pageSize;
    const ispId = req.userId;

    const { rows, count } = await CompanyInformation.findAndCountAll({
      where: { ispId },
      offset,
      limit: Number(pageSize),
      order: [["createdAt", "DESC"]],
      raw: true,
    });

    const enriched = await Promise.all(
      rows.map(async (r) => {
        const memberCount = r.userId
          ? await Member.count({
              include: {
                model: Vendor,
                where: { userId: r.userId },
                required: true,
              },
            })
          : 0;
        return { ...r, memberCount };
      })
    );

    return res.json({
      success: true,
      data: { rows: enriched, count },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const getMitraDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const ispId = req.userId;

    const company = await CompanyInformation.findOne({
      where: { id, ispId },
      raw: true,
    });
    if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });

    const memberCount = company.userId
      ? await Member.count({
          include: {
            model: Vendor,
            where: { userId: company.userId },
            required: true,
          },
        })
      : 0;

    return res.json({
      success: true,
      data: { ...company, memberCount },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const getMitraStats = async (req, res) => {
  try {
    const { id } = req.params;
    const ispId = req.userId;

    const company = await CompanyInformation.findOne({
      where: { id, ispId },
    });
    if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });

    const memberCount = company.userId
      ? await Member.count({
          include: {
            model: Vendor,
            where: { userId: company.userId },
            required: true,
          },
        })
      : 0;

    const totalRevenue = company.userId
      ? await HistoryPayment.sum("total_amount", {
          where: {
            status: "SUCCESS",
            "$vendor.userId$": company.userId,
          },
          include: {
            model: Vendor,
            attributes: [],
            required: true,
          },
        })
      : 0;

    const recentPayments = company.userId
      ? await HistoryPayment.findAll({
          attributes: ["id", "invoiceNo", "total_amount", "status", "createdAt"],
          where: {
            "$vendor.userId$": company.userId,
          },
          include: {
            model: Vendor,
            attributes: ["name"],
            required: true,
          },
          order: [["createdAt", "DESC"]],
          limit: 5,
          raw: true,
          nest: true,
        })
      : [];

    return res.json({
      success: true,
      data: {
        memberCount,
        totalRevenue: totalRevenue || 0,
        recentPayments,
      },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const getMitraCustomers = async (req, res) => {
  try {
    const { id } = req.params;
    const { page = 1, pageSize = 20 } = req.query;
    const offset = (page - 1) * pageSize;
    const ispId = req.userId;

    const company = await CompanyInformation.findOne({
      where: { id, ispId },
    });
    if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });

    const { rows, count } = await Member.findAndCountAll({
      include: {
        model: Vendor,
        where: { userId: company.userId },
        required: true,
      },
      offset,
      limit: Number(pageSize),
      order: [["createdAt", "DESC"]],
      raw: true,
    });

    return res.json({
      success: true,
      data: { rows, count },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};
