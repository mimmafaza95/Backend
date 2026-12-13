import { Op, fn, col } from "sequelize";
import CompanyInformation from "../../models/CompanyInformation.js";
import Member from "../../models/Member.js";
import Vendor from "../../models/Vendor.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import { resolveOwnerIds, resolveAccessibleVendorIds, hasPermission } from "../../helper/ispScope.js";
import { calculateBalanceMetrics } from "../vendor/dashboardController.js";

// Ringkasan dashboard: pendapatan & piutang bulan ini (alur sama platform
// /vendor/dashboard/summary, reuse calculateBalanceMetrics dengan scope ISP).
export const getDashboardSummary = async (req, res) => {
  try {
    const vendorIds = await resolveAccessibleVendorIds(req);
    const data = await calculateBalanceMetrics(vendorIds);

    // Tanpa izin laporan keuangan (report_view) → data keuangan di-nol-kan,
    // metrik non-keuangan (jumlah pelanggan) tetap dikirim.
    if (!(await hasPermission(req, "report_view"))) {
      return res.json({
        success: true,
        data: {
          ...data,
          balance: 0,
          balancePending: 0,
          income: { ...(data.income || {}), now: 0 },
          receivable: 0,
          countIncome: 0,
          countReceivable: 0,
          voucherSales: 0,
          countVoucherSales: 0,
          pendingSettlement: { totalAmount: 0, totalCount: 0 },
        },
      });
    }
    return res.json({ success: true, data });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const getDashboardAnalytics = async (req, res) => {
  try {
    const ownerIds = await resolveOwnerIds(req);
    const canViewFinance = await hasPermission(req, "report_view");

    const vendors = await Vendor.findAll({
      where: { userId: { [Op.in]: ownerIds } },
      attributes: ["id"],
      raw: true,
    });
    const vendorIds = vendors.map((v) => v.id);

    const totalMitra =
      req.role === "isp"
        ? await CompanyInformation.count({ where: { ispId: req.userId } })
        : 0;

    const totalMembers = vendorIds.length
      ? await Member.count({ where: { vendorId: { [Op.in]: vendorIds } } })
      : 0;

    const onlineUsers = vendorIds.length
      ? await Member.count({
          where: { vendorId: { [Op.in]: vendorIds }, isConnected: true },
        })
      : 0;

    const totalRevenue =
      canViewFinance && vendorIds.length
        ? await HistoryPayment.sum("totalAmount", {
            where: { status: "SUCCESS", vendorId: { [Op.in]: vendorIds } },
          })
        : 0;

    const recentTransactions =
      canViewFinance && vendorIds.length
      ? await HistoryPayment.findAll({
          attributes: ["id", "invoiceId", "totalAmount", "status", "createdAt"],
          where: { status: "SUCCESS", vendorId: { [Op.in]: vendorIds } },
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

    const topCompanies =
      req.role === "isp"
        ? await CompanyInformation.findAll({
            where: { ispId: req.userId },
            attributes: ["id", "name", "vendorCode"],
            raw: true,
          })
        : [];

    const packageDistributionRaw = vendorIds.length
      ? await Member.findAll({
          attributes: ["profile", [fn("COUNT", col("id")), "total"]],
          where: { vendorId: { [Op.in]: vendorIds } },
          group: ["profile"],
          raw: true,
        })
      : [];

    const packageTotal = packageDistributionRaw.reduce(
      (sum, item) => sum + Number(item.total || 0),
      0,
    );
    const packageDistribution = packageDistributionRaw.map((item) => ({
      name: item.profile || "Lainnya",
      value: Number(item.total || 0),
      percentage:
        packageTotal > 0
          ? Number(((item.total / packageTotal) * 100).toFixed(1))
          : 0,
    }));

    return res.json({
      success: true,
      data: {
        summary: {
          totalCompanies: totalMitra,
          totalVendors: totalMitra,
          totalMembers,
          onlineUsers,
          activeSubscriptions: totalMitra,
          totalRevenue: totalRevenue || 0,
        },
        recentTransactions,
        rankings: { topCompaniesByMembers: topCompanies },
        charts: { packageDistribution },
      },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};
