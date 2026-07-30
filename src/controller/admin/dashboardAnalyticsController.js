import * as Sentry from "@sentry/node";
import Users from "../../models/Users.js";
import { Op, Sequelize, fn, col, literal } from "sequelize";
import WhatsappModule from "../../models/WhatsappModule.js";
import OnlineUsers from "../../helper/UserOnline.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Vendor from "../../models/Vendor.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import Member from "../../models/Member.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import RekeningVendor from "../../models/RekeningVendor.js";

/**
 * Get simple dashboard summary for admin (FAST)
 */
export const getDashboardAnalytics = async (req, res) => {
  try {
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth() + 1;
    const currentYear = currentDate.getFullYear();

    // 1. Summary Cards
    const [
      totalCompanies,
      totalVendors,
      totalMembers,
      activeSubscriptions,
      pendingWithdraw,
      expiringSoon,
      paidCompaniesCount,
      estimatedMonthlyRevenue,
    ] = await Promise.all([
      // Total Companies (Users with role vendor and no parent userId)
      Users.count({
        where: {
          role: "vendor",
          userId: null,
        },
      }),
      // Total Vendors
      Vendor.count(),
      // Total Members across all vendors
      Member.count(),
      // Active Subscriptions (exclude expired & free package)
      VendorSubscription.count({
        where: {
          status: "active",
          endDate: { [Op.gte]: Sequelize.literal('CURDATE()') },
        },
        include: {
          model: Package,
          where: { slug: { [Op.ne]: 'free' } },
          required: true,
        },
      }),
      // Pending Withdraw Requests
      HistoryPayment.count({
        where: {
          paymentType: "withdraw",
          status: "PENDING",
        },
      }),
      // Subscriptions expiring in next 7 days
      VendorSubscription.count({
        where: {
          status: "active",
          endDate: {
            [Op.between]: [
              currentDate,
              new Date(currentDate.getTime() + 7 * 24 * 60 * 60 * 1000),
            ],
          },
        },
      }),
      // Total Companies that have successfully paid this month
      BussinessHistoryPayment.count({
        distinct: true,
        col: "userId",
        where: {
          status: "SUCCESS",
          paymentType: "payment_package",
          [Op.and]: [
            Sequelize.where(fn("MONTH", col("createdAt")), currentMonth),
            Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
          ],
        },
      }),
      // Estimated monthly revenue from monthly subscriptions only
      // Annual subscriptions (p.termine = 'tahun') treated as bonus in payment month
      VendorSubscription.sequelize.query(
        `SELECT COALESCE(SUM(
           vs.price / GREATEST(ROUND(DATEDIFF(vs.endDate, vs.startDate) / 30.44), 1)
         ),0) as total FROM vendor_subcription vs
         INNER JOIN package p ON vs.packageId = p.id
         LEFT JOIN users u ON vs.userId = u.id
         WHERE vs.status = 'active' AND vs.endDate >= CURDATE() AND p.slug != 'free'
         AND p.termine = 'bulan'
         AND (u.name IS NULL OR u.name NOT IN ('Abdul Rojak','RENGGANIS NETWORK MEDIA','Wiku ID','yosa'))`,
        { type: Sequelize.QueryTypes.SELECT, plain: true }
      ),
    ]);

    // 2. Revenue This Month (from subscription payments)
    const revenueThisMonth = await BussinessHistoryPayment.findOne({
      attributes: [[Sequelize.fn("SUM", Sequelize.col("amount")), "total"]],
      where: {
        status: "SUCCESS",
        paymentType: "payment_package",
        [Op.and]: [
          Sequelize.where(fn("MONTH", col("createdAt")), currentMonth),
          Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
        ],
      },
      raw: true,
    });

    // 3. Revenue Last Month for comparison
    const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear;

    const revenueLastMonth = await BussinessHistoryPayment.findOne({
      attributes: [[Sequelize.fn("SUM", Sequelize.col("amount")), "total"]],
      where: {
        status: "SUCCESS",
        paymentType: "payment_package",
        [Op.and]: [
          Sequelize.where(fn("MONTH", col("createdAt")), lastMonth),
          Sequelize.where(fn("YEAR", col("createdAt")), lastMonthYear),
        ],
      },
      raw: true,
    });

    // 11. Total Balance All Vendors
    const totalVendorBalance = await Vendor.sum("balance", {
      where: {
        balance: {
          [Op.gt]: 0,
        },
      },
    });

    // 13. New companies this month
    const newCompaniesThisMonth = await Users.count({
      where: {
        role: "vendor",
        userId: null,
        [Op.and]: [
          Sequelize.where(fn("MONTH", col("createdAt")), currentMonth),
          Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
        ],
      },
    });

    // 15. Online users count
    const onlineUsersList = await OnlineUsers.getListUser();

    // Calculate revenue growth percentage
    const currentRevenue = parseFloat(revenueThisMonth?.total) || 0;
    const lastRevenue = parseFloat(revenueLastMonth?.total) || 0;
    const revenueGrowth =
      lastRevenue > 0
        ? (((currentRevenue - lastRevenue) / lastRevenue) * 100).toFixed(2)
        : 0;

    return res.json({
      success: true,
      data: {
        summary: {
          totalCompanies,
          totalVendors,
          totalMembers,
          activeSubscriptions,
          pendingWithdraw,
          expiringSoon,
          newCompaniesThisMonth,
          onlineUsers: onlineUsersList?.count || 0,
          totalVendorBalance: totalVendorBalance || 0,
          paidCompaniesCount: paidCompaniesCount || 0,
        },
        estimatedMonthlyRevenue: parseFloat(estimatedMonthlyRevenue?.total) || 0,
        revenue: {
          thisMonth: currentRevenue,
          lastMonth: lastRevenue,
          growth: parseFloat(revenueGrowth),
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

/**
 * Get detailed dashboard analytics (Charts, Rankings, Transactions) - HEAVY
 */
export const getDashboardDetails = async (req, res) => {
  try {
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth() + 1;
    const currentYear = currentDate.getFullYear();

    // 1. Monthly Revenue Chart (last 12 months)
    const monthlyRevenue = await BussinessHistoryPayment.findAll({
      attributes: [
        [Sequelize.fn("YEAR", Sequelize.col("createdAt")), "year"],
        [Sequelize.fn("MONTH", Sequelize.col("createdAt")), "month"],
        [Sequelize.fn("SUM", Sequelize.col("amount")), "total"],
        [Sequelize.fn("COUNT", Sequelize.col("id")), "count"],
      ],
      where: {
        status: "SUCCESS",
        paymentType: "payment_package",
        createdAt: {
          [Op.gte]: new Date(
            currentDate.getFullYear() - 1,
            currentDate.getMonth(),
            1,
          ),
        },
      },
      group: [
        Sequelize.fn("YEAR", Sequelize.col("createdAt")),
        Sequelize.fn("MONTH", Sequelize.col("createdAt")),
      ],
      order: [
        [Sequelize.fn("YEAR", Sequelize.col("createdAt")), "ASC"],
        [Sequelize.fn("MONTH", Sequelize.col("createdAt")), "ASC"],
      ],
      raw: true,
    });

    // 2. Company/Vendor Growth Chart (last 12 months)
    const vendorGrowth = await Users.findAll({
      attributes: [
        [Sequelize.fn("YEAR", Sequelize.col("createdAt")), "year"],
        [Sequelize.fn("MONTH", Sequelize.col("createdAt")), "month"],
        [Sequelize.fn("COUNT", Sequelize.col("id")), "count"],
      ],
      where: {
        role: "vendor",
        userId: null,
        createdAt: {
          [Op.gte]: new Date(
            currentDate.getFullYear() - 1,
            currentDate.getMonth(),
            1,
          ),
        },
      },
      group: [
        Sequelize.fn("YEAR", Sequelize.col("createdAt")),
        Sequelize.fn("MONTH", Sequelize.col("createdAt")),
      ],
      order: [
        [Sequelize.fn("YEAR", Sequelize.col("createdAt")), "ASC"],
        [Sequelize.fn("MONTH", Sequelize.col("createdAt")), "ASC"],
      ],
      raw: true,
    });

    // 3. Package Distribution (Pie Chart)
    const packageDistribution = await VendorSubscription.findAll({
      attributes: [
        "packageId",
        [
          Sequelize.fn("COUNT", Sequelize.col("vendor_subcription.id")),
          "count",
        ],
      ],
      include: [
        {
          model: Package,
          attributes: ["name", "id"],
          required: false,
        },
      ],
      where: {
        status: "active",
      },
      group: ["packageId", "package.id", "package.name"],
      raw: true,
      nest: true,
    });

    // 4. Optimized Top 10 Companies by Members
    const topCompaniesByMembers = await Users.findAll({
      where: {
        role: "vendor",
        userId: null,
      },
      attributes: [
        "id",
        "name",
        "email",
        "imageProfile",
        [
          Sequelize.literal(`(
          SELECT COUNT(*) 
          FROM member AS m 
          WHERE m.vendorId IN (
            SELECT v.id FROM vendor AS v WHERE v.userId = users.id
          )
        )`),
          "memberCount",
        ],
      ],
      include: [
        {
          model: CompanyInformation,
          attributes: ["name", "vendorLogo"],
        },
      ],
      order: [[Sequelize.literal("memberCount"), "DESC"]],
      limit: 10,
    });

    // Transform for consistency
    const sanitizedTopMembers = topCompaniesByMembers.map((company) => ({
      id: company.id,
      name: company.company_information?.name || company.name,
      email: company.email,
      logo: company.company_information?.vendorLogo || company.imageProfile,
      memberCount: parseInt(company.get("memberCount")) || 0,
    }));

    // 5. Top 10 Companies by Revenue
    const topCompaniesByRevenue = await BussinessHistoryPayment.findAll({
      attributes: [
        "userId",
        [Sequelize.fn("SUM", Sequelize.col("amount")), "totalRevenue"],
        [
          Sequelize.fn("COUNT", Sequelize.col("bussiness_history_payment.id")),
          "transactionCount",
        ],
      ],
      include: [
        {
          model: Users,
          attributes: ["id", "name", "email", "imageProfile"],
          include: [
            {
              model: CompanyInformation,
              attributes: ["name", "vendorLogo"],
            },
          ],
        },
      ],
      where: {
        status: "SUCCESS",
        paymentType: "payment_package",
      },
      group: [
        "userId",
        "user.id",
        "user.name",
        "user.email",
        "user.imageProfile",
        "user.company_information.id",
        "user.company_information.name",
        "user.company_information.vendorLogo",
      ],
      order: [[Sequelize.fn("SUM", Sequelize.col("amount")), "DESC"]],
      limit: 10,
      raw: true,
      nest: true,
    });

    // 6. Subscription Status Overview
    const subscriptionStatus = await VendorSubscription.findAll({
      attributes: [
        "status",
        [Sequelize.fn("COUNT", Sequelize.col("id")), "count"],
      ],
      group: ["status"],
      raw: true,
    });

    // 7. Recent Transactions (last 10)
    const recentTransactions = await BussinessHistoryPayment.findAll({
      where : {
        paymentType : "payment_package"
      },
      include: [
        {
          model: Users,
          attributes: ["id", "name", "email", "imageProfile"],
          include: [
            {
              model: CompanyInformation,
              attributes: ["name", "vendorLogo"],
            },
          ],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: 10,
    });

    // 8. Daily Revenue for current month
    const dailyRevenueThisMonth = await BussinessHistoryPayment.findAll({
      attributes: [
        [Sequelize.fn("DATE", Sequelize.col("createdAt")), "date"],
        [Sequelize.fn("SUM", Sequelize.col("amount")), "total"],
      ],
      where: {
        status: "SUCCESS",
        paymentType: "payment_package",
        [Op.and]: [
          Sequelize.where(fn("MONTH", col("createdAt")), currentMonth),
          Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
        ],
      },
      group: [Sequelize.fn("DATE", Sequelize.col("createdAt"))],
      order: [[Sequelize.fn("DATE", Sequelize.col("createdAt")), "ASC"]],
      raw: true,
    });

    return res.json({
      success: true,
      data: {
        charts: {
          monthlyRevenue,
          vendorGrowth,
          dailyRevenueThisMonth,
          packageDistribution: packageDistribution.map((p) => ({
            packageId: p.packageId,
            packageName: p.package?.name || "Tanpa Paket",
            count: p.count,
          })),
          subscriptionStatus,
        },
        rankings: {
          topCompaniesByMembers: sanitizedTopMembers,
          topCompaniesByRevenue,
        },
        recentTransactions,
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

/**
 * Get detailed company statistics
 */
export const getCompanyStats = async (req, res) => {
  try {
    const { period = "30" } = req.query; // days
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(period));

    // Companies created in period
    const newCompanies = await Users.findAll({
      where: {
        role: "vendor",
        userId: null,
        createdAt: {
          [Op.gte]: startDate,
        },
      },
      include: [
        {
          model: CompanyInformation,
          attributes: ["name", "vendorLogo", "whatsappNo"],
        },
        {
          model: VendorSubscription,
          include: [{ model: Package }],
        },
      ],
      order: [["createdAt", "DESC"]],
      attributes: [
        "id",
        "name",
        "email",
        "imageProfile",
        "createdAt",
        "verifiedAt",
      ],
    });

    return res.json({
      success: true,
      data: newCompanies,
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

/**
 * Get transaction analytics
 */
export const getTransactionAnalytics = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    let whereCondition = {
      status: "SUCCESS",
      paymentType: "payment_package",
    };

    if (startDate && endDate) {
      whereCondition.createdAt = {
        [Op.between]: [new Date(startDate), new Date(endDate)],
      };
    }

    // Transaction by payment type
    const byPaymentType = await BussinessHistoryPayment.findAll({
      attributes: [
        "paymentType",
        [Sequelize.fn("COUNT", Sequelize.col("id")), "count"],
        [Sequelize.fn("SUM", Sequelize.col("amount")), "total"],
      ],
      where: whereCondition,
      group: ["paymentType"],
      raw: true,
    });

    // Transaction by status
    const byStatus = await BussinessHistoryPayment.findAll({
      attributes: [
        "status",
        [Sequelize.fn("COUNT", Sequelize.col("id")), "count"],
        [Sequelize.fn("SUM", Sequelize.col("amount")), "total"],
      ],
      group: ["status"],
      raw: true,
    });

    return res.json({
      success: true,
      data: {
        byPaymentType,
        byStatus,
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

/**
 * Get daily voucher sales analytics based on adminFee
 */
export const getVoucherAnalytics = async (req, res) => {
  try {
    const { month, year } = req.query;
    const currentDate = new Date();
    const isAllMonths = month === "all";
    const targetMonth =
      month && !isAllMonths ? parseInt(month) : currentDate.getMonth() + 1;
    const targetYear = year ? parseInt(year) : currentDate.getFullYear();

    let whereCondition = {
      status: "SUCCESS",
      paymentType: "purchase_voucher",
    };

    let andConditions = [
      Sequelize.where(fn("YEAR", col("createdAt")), targetYear),
    ];

    if (!isAllMonths) {
      andConditions.push(
        Sequelize.where(fn("MONTH", col("createdAt")), targetMonth),
      );
    }

    whereCondition[Op.and] = andConditions;

    let attributes = [
      [Sequelize.fn("SUM", Sequelize.col("adminFee")), "totalAdminFee"],
      [Sequelize.fn("COUNT", Sequelize.col("id")), "count"],
    ];

    let group = [];
    let order = [];

    if (isAllMonths) {
      attributes.push([
        Sequelize.fn("MONTH", Sequelize.col("createdAt")),
        "month",
      ]);
      group = [Sequelize.fn("MONTH", Sequelize.col("createdAt"))];
      order = [[Sequelize.fn("MONTH", Sequelize.col("createdAt")), "ASC"]];
    } else {
      attributes.push([
        Sequelize.fn("DATE", Sequelize.col("createdAt")),
        "date",
      ]);
      group = [Sequelize.fn("DATE", Sequelize.col("createdAt"))];
      order = [[Sequelize.fn("DATE", Sequelize.col("createdAt")), "ASC"]];
    }

    const voucherSales = await HistoryPayment.findAll({
      attributes,
      where: whereCondition,
      group,
      order,
      raw: true,
    });

    const summary = await HistoryPayment.findOne({
      attributes: [
        [Sequelize.fn("SUM", Sequelize.col("adminFee")), "totalAdminFee"],
        [Sequelize.fn("COUNT", Sequelize.col("id")), "totalTransactions"],
      ],
      where: whereCondition,
      raw: true,
    });

    return res.json({
      success: true,
      data: {
        isAllMonths,
        sales: voucherSales,
        summary: {
          totalAdminFee: parseFloat(summary?.totalAdminFee) || 0,
          totalTransactions: parseInt(summary?.totalTransactions) || 0,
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
