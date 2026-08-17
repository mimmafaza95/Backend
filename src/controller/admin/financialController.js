import * as Sentry from "@sentry/node";
import { Op, Sequelize, fn, col, literal } from "sequelize";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import Member from "../../models/Member.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";

/**
 * Get comprehensive financial overview for admin
 */
export const getFinancialOverview = async (req, res) => {
  try {
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth() + 1;
    const currentYear = currentDate.getFullYear();
    const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear;

    // 1. Subscription Revenue (from BussinessHistoryPayment)
    const [revenueThisMonth, revenueLastMonth, revenueThisYear, totalRevenue] =
      await Promise.all([
        // This month
        BussinessHistoryPayment.sum("amount", {
          where: {
            status: "SUCCESS",
            paymentType: "payment_package",
            [Op.and]: [
              Sequelize.where(fn("MONTH", col("createdAt")), currentMonth),
              Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
            ],
          },
        }),
        // Last month
        BussinessHistoryPayment.sum("amount", {
          where: {
            status: "SUCCESS",
            paymentType: "payment_package",
            [Op.and]: [
              Sequelize.where(fn("MONTH", col("createdAt")), lastMonth),
              Sequelize.where(fn("YEAR", col("createdAt")), lastMonthYear),
            ],
          },
        }),
        // This year
        BussinessHistoryPayment.sum("amount", {
          where: {
            status: "SUCCESS",
            paymentType: "payment_package",
            [Op.and]: [
              Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
            ],
          },
        }),
        // All time
        BussinessHistoryPayment.sum("amount", {
          where: { status: "SUCCESS", paymentType: "payment_package" },
        }),
      ]);

    // 2. Member Revenue (from HistoryPayment - member transactions)
    const [
      memberRevenueThisMonth,
      memberRevenueLastMonth,
      memberRevenueThisYear,
      totalMemberRevenue,
    ] = await Promise.all([
      HistoryPayment.sum("amount", {
        where: {
          status: "SUCCESS",
          paymentType: { [Op.not]: "withdraw" },
          [Op.and]: [
            Sequelize.where(fn("MONTH", col("createdAt")), currentMonth),
            Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
          ],
        },
      }),
      HistoryPayment.sum("amount", {
        where: {
          status: "SUCCESS",
          paymentType: { [Op.not]: "withdraw" },
          [Op.and]: [
            Sequelize.where(fn("MONTH", col("createdAt")), lastMonth),
            Sequelize.where(fn("YEAR", col("createdAt")), lastMonthYear),
          ],
        },
      }),
      HistoryPayment.sum("amount", {
        where: {
          status: "SUCCESS",
          paymentType: { [Op.not]: "withdraw" },
          [Op.and]: [
            Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
          ],
        },
      }),
      HistoryPayment.sum("amount", {
        where: {
          status: "SUCCESS",
          paymentType: { [Op.not]: "withdraw" },
        },
      }),
    ]);

    // 3. Pending Withdrawals
    const [pendingWithdrawals, pendingWithdrawAmount] = await Promise.all([
      HistoryPayment.count({
        where: {
          paymentType: "withdraw",
          status: "PENDING",
        },
      }),
      HistoryPayment.sum("amount", {
        where: {
          paymentType: "withdraw",
          status: "PENDING",
        },
      }),
    ]);

    // 4. Total Vendor Balances
    const totalVendorBalance = await Vendor.sum("balance");

    // 5. Transaction counts
    const [
      successTransactions,
      pendingTransactions,
      failedTransactions,
      transactionsThisMonth,
    ] = await Promise.all([
      BussinessHistoryPayment.count({
        where: {
          status: "SUCCESS",
          paymentType: "payment_package",
        },
      }),
      BussinessHistoryPayment.count({
        where: {
          status: "PENDING",
          paymentType: "payment_package",
        },
      }),
      BussinessHistoryPayment.count({
        where: {
          status: "FAILED",
          paymentType: "payment_package",
        },
      }),
      BussinessHistoryPayment.count({
        where: {
          paymentType: "payment_package",
          [Op.and]: [
            Sequelize.where(fn("MONTH", col("createdAt")), currentMonth),
            Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
          ],
        },
      }),
    ]);

    // 6. Monthly revenue chart (12 months)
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
          [Op.gte]: new Date(currentYear - 1, currentMonth - 1, 1),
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

    // 7. Revenue by Package (Hanya yang menghasilkan revenue > 0)
    const revenueByPackage = await BussinessHistoryPayment.findAll({
      attributes: [
        [
          Sequelize.fn(
            "SUM",
            Sequelize.col("bussiness_history_payment.amount"),
          ),
          "total",
        ],
        [
          Sequelize.fn("COUNT", Sequelize.col("bussiness_history_payment.id")),
          "count",
        ],
      ],
      include: [
        {
          model: VendorSubscription,
          attributes: ["packageId"],
          required: true,
          include: [
            {
              model: Package,
              attributes: ["name"],
              required: true,
            },
          ],
        },
      ],
      where: {
        status: "SUCCESS",
        paymentType: "payment_package",
        amount: { [Op.gt]: 0 }, // Menghilangkan paket gratis dari chart revenue
      },
      group: [
        "vendor_subcription.packageId",
        "vendor_subcription.package.id",
        "vendor_subcription.package.name",
      ],
      raw: true,
      nest: true,
    });

    // 8. Daily revenue for current month
    const dailyRevenue = await BussinessHistoryPayment.findAll({
      attributes: [
        [Sequelize.fn("DATE", Sequelize.col("createdAt")), "date"],
        [Sequelize.fn("SUM", Sequelize.col("amount")), "total"],
        [Sequelize.fn("COUNT", Sequelize.col("id")), "count"],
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

    // 9. Expired subscriptions (users who haven't renewed this month)
    const firstDayOfMonth = new Date(currentYear, currentMonth - 1, 1);
    const firstDayOfNextMonth = new Date(currentYear, currentMonth, 1);
    const expiredSubscriptions = await VendorSubscription.findAll({
      attributes: ["id", "userId", "endDate", "price", "status"],
      include: [
        {
          model: Package,
          attributes: ["id", "name", "slug", "price"],
          where: { slug: { [Op.ne]: "free" } },
          required: true,
        },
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
        endDate: {
          [Op.gte]: firstDayOfMonth,
          [Op.lt]: firstDayOfNextMonth,
        },
        [Op.or]: [
          { status: "active" },
          { status: "disable" },
        ],
      },
      order: [["endDate", "DESC"]],
      raw: true,
      nest: true,
    });

    const expiredSubscriptionsData = expiredSubscriptions.map((sub) => {
      const endDate = new Date(sub.endDate);
      const now = new Date();
      const daysExpired = Math.floor(
        (now - endDate) / (1000 * 60 * 60 * 24)
      );
      return {
        userId: sub.userId,
        companyName: sub.user?.company_information?.name || sub.user?.name,
        email: sub.user?.email,
        logo: sub.user?.company_information?.vendorLogo || sub.user?.imageProfile,
        packageName: sub.package?.name,
        packageSlug: sub.package?.slug,
        endDate: sub.endDate,
        daysExpired,
        price: sub.price || sub.package?.price || 0,
      };
    });

    // 10. Revenue projection up to day 30
    const daysElapsed = new Date().getDate();
    const daysInMonth = 30;
    const daysRemaining = daysInMonth - daysElapsed;
    const totalDailyRevenue = dailyRevenue.reduce(
      (sum, item) => sum + parseFloat(item.total || 0),
      0
    );
    const dailyAverage = daysElapsed > 0 ? totalDailyRevenue / daysElapsed : 0;
    const projectedTotal = dailyAverage * daysInMonth;
    const remainingRevenue = Math.max(0, projectedTotal - totalDailyRevenue);

    // 11. Top paying companies
    const topPayingCompanies = await BussinessHistoryPayment.findAll({
      attributes: [
        "userId",
        [
          Sequelize.fn(
            "SUM",
            Sequelize.col("bussiness_history_payment.amount"),
          ),
          "totalPaid",
        ],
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
      order: [
        [
          Sequelize.fn(
            "SUM",
            Sequelize.col("bussiness_history_payment.amount"),
          ),
          "DESC",
        ],
      ],
      limit: 10,
      raw: true,
      nest: true,
    });

    // Calculate growth
    const subscriptionGrowth =
      revenueLastMonth > 0
        ? (((revenueThisMonth || 0) - (revenueLastMonth || 0)) /
            revenueLastMonth) *
          100
        : 0;

    const memberGrowth =
      memberRevenueLastMonth > 0
        ? (((memberRevenueThisMonth || 0) - (memberRevenueLastMonth || 0)) /
            memberRevenueLastMonth) *
          100
        : 0;

    return res.json({
      success: true,
      data: {
        // Summary
        summary: {
          subscriptionRevenue: {
            thisMonth: revenueThisMonth || 0,
            lastMonth: revenueLastMonth || 0,
            thisYear: revenueThisYear || 0,
            allTime: totalRevenue || 0,
            growth: subscriptionGrowth.toFixed(2),
          },
          memberRevenue: {
            thisMonth: memberRevenueThisMonth || 0,
            lastMonth: memberRevenueLastMonth || 0,
            thisYear: memberRevenueThisYear || 0,
            allTime: totalMemberRevenue || 0,
            growth: memberGrowth.toFixed(2),
          },
          withdrawals: {
            pending: pendingWithdrawals,
            pendingAmount: pendingWithdrawAmount || 0,
          },
          vendorBalances: totalVendorBalance || 0,
          transactions: {
            success: successTransactions,
            pending: pendingTransactions,
            failed: failedTransactions,
            thisMonth: transactionsThisMonth,
          },
        },
        // Charts
        charts: {
          monthlyRevenue,
          dailyRevenue,
          revenueByPackage: revenueByPackage.map((item) => ({
            packageName:
              item.vendor_subcription?.package?.name || "Tanpa Paket",
            total: item.total,
            count: item.count,
          })),
        },
        // Expired subscriptions
        expiredSubscriptions: expiredSubscriptionsData,
        // Revenue projection
        revenueProjection: {
          dailyAverage: Math.round(dailyAverage),
          projectedTotal: Math.round(projectedTotal),
          remainingRevenue: Math.round(remainingRevenue),
          daysElapsed,
          daysRemaining,
          daysInMonth,
          currentMonthRevenue: totalDailyRevenue,
        },
        // Rankings
        topPayingCompanies: topPayingCompanies.map((item) => ({
          userId: item.userId,
          name: item.user?.company_information?.name || item.user?.name,
          email: item.user?.email,
          logo:
            item.user?.company_information?.vendorLogo ||
            item.user?.imageProfile,
          totalPaid: item.totalPaid,
          transactionCount: item.transactionCount,
        })),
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
 * Get detailed subscription payment history
 */
export const getSubscriptionPayments = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 20,
      search = "",
      status = null,
      startDate = null,
      endDate = null,
      packageId = null,
    } = req.query;

    let whereCondition = {
      paymentType: "payment_package",
    };

    if (status) {
      whereCondition.status = status;
    }

    if (search) {
      whereCondition[Op.or] = [
        { invoiceId: { [Op.like]: `%${search}%` } },
        { title: { [Op.like]: `%${search}%` } },
        { "$user.name$": { [Op.like]: `%${search}%` } },
        { "$user.email$": { [Op.like]: `%${search}%` } },
      ];
    }

    if (startDate && endDate) {
      whereCondition.createdAt = {
        [Op.between]: [new Date(startDate), new Date(endDate)],
      };
    }

    const payments = await BussinessHistoryPayment.findAndCountAll({
      where: whereCondition,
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
        {
          model: VendorSubscription,
          attributes: ["id", "packageId", "status"],
          include: [
            {
              model: Package,
              attributes: ["name", "id"],
            },
          ],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    // Calculate totals for filtered data
    const totals = await BussinessHistoryPayment.findOne({
      attributes: [
        [Sequelize.fn("SUM", Sequelize.col("amount")), "totalAmount"],
        [Sequelize.fn("COUNT", Sequelize.col("id")), "totalCount"],
      ],
      where: {
        ...whereCondition,
        status: "SUCCESS",
      },
      raw: true,
    });

    return res.json({
      success: true,
      data: payments,
      totals: {
        amount: totals?.totalAmount || 0,
        count: totals?.totalCount || 0,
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
 * Export financial data
 */
export const exportFinancialData = async (req, res) => {
  try {
    const {
      type = "subscription",
      startDate = null,
      endDate = null,
      status = null,
    } = req.query;

    let whereCondition = {
      paymentType: "payment_package",
    };

    if (status) {
      whereCondition.status = status;
    }

    if (startDate && endDate) {
      whereCondition.createdAt = {
        [Op.between]: [new Date(startDate), new Date(endDate)],
      };
    }

    let data = [];

    if (type === "subscription") {
      const payments = await BussinessHistoryPayment.findAll({
        where: whereCondition,
        include: [
          {
            model: Users,
            attributes: ["id", "name", "email"],
            include: [
              {
                model: CompanyInformation,
                attributes: ["name"],
              },
            ],
          },
          {
            model: VendorSubscription,
            attributes: ["packageId"],
            include: [
              {
                model: Package,
                attributes: ["name"],
              },
            ],
          },
        ],
        order: [["createdAt", "DESC"]],
      });

      data = payments.map((p) => ({
        invoiceId: p.invoiceId,
        companyName: p.user?.company_information?.name || p.user?.name,
        email: p.user?.email,
        package: p.vendor_subcription?.package?.name,
        amount: p.amount,
        status: p.status,
        paymentMethod: p.paymentMethod,
        createdAt: p.createdAt,
      }));
    } else if (type === "member") {
      const payments = await HistoryPayment.findAll({
        where: {
          ...whereCondition,
          paymentType: { [Op.not]: "withdraw" },
        },
        include: [
          {
            model: Member,
            attributes: ["id", "username", "customerCode"],
          },
        ],
        order: [["createdAt", "DESC"]],
      });

      data = payments.map((p) => ({
        invoiceId: p.invoiceId,
        memberName: p.name || p.member?.username,
        customerCode: p.member?.customerCode,
        amount: p.amount,
        status: p.status,
        paymentType: p.paymentType,
        createdAt: p.createdAt,
      }));
    } else if (type === "withdraw") {
      const withdrawals = await HistoryPayment.findAll({
        where: {
          ...whereCondition,
          paymentType: "withdraw",
        },
        include: [
          {
            model: RekeningVendor,
            attributes: ["bank", "accountNumber", "name"],
          },
        ],
        order: [["createdAt", "DESC"]],
      });

      data = withdrawals.map((w) => ({
        invoiceId: w.invoiceId,
        name: w.name,
        bank: w.rekening_vendor?.bank,
        accountNumber: w.rekening_vendor?.accountNumber,
        accountName: w.rekening_vendor?.name,
        amount: w.amount,
        status: w.status,
        createdAt: w.createdAt,
      }));
    }

    return res.json({
      success: true,
      data,
      total: data.length,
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
 * Get revenue analytics by period
 */
export const getRevenueAnalytics = async (req, res) => {
  try {
    const { period = "monthly", year = new Date().getFullYear() } = req.query;

    let groupBy, dateFormat;
    if (period === "daily") {
      groupBy = Sequelize.fn("DATE", Sequelize.col("createdAt"));
      dateFormat = "%Y-%m-%d";
    } else if (period === "weekly") {
      groupBy = Sequelize.fn("WEEK", Sequelize.col("createdAt"));
      dateFormat = "%Y-W%V";
    } else {
      groupBy = [
        Sequelize.fn("YEAR", Sequelize.col("createdAt")),
        Sequelize.fn("MONTH", Sequelize.col("createdAt")),
      ];
    }

    const analytics = await BussinessHistoryPayment.findAll({
      attributes: [
        [Sequelize.fn("YEAR", Sequelize.col("createdAt")), "year"],
        [Sequelize.fn("MONTH", Sequelize.col("createdAt")), "month"],
        [Sequelize.fn("SUM", Sequelize.col("amount")), "revenue"],
        [Sequelize.fn("COUNT", Sequelize.col("id")), "transactions"],
        [
          Sequelize.fn(
            "COUNT",
            Sequelize.fn("DISTINCT", Sequelize.col("userId")),
          ),
          "uniqueCustomers",
        ],
      ],
      where: {
        status: "SUCCESS",
        paymentType: "payment_package",
        [Op.and]: [Sequelize.where(fn("YEAR", col("createdAt")), year)],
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

    // Calculate averages
    const totalRevenue = analytics.reduce(
      (sum, a) => sum + parseFloat(a.revenue || 0),
      0,
    );
    const totalTransactions = analytics.reduce(
      (sum, a) => sum + parseInt(a.transactions || 0),
      0,
    );
    const avgRevenue =
      analytics.length > 0 ? totalRevenue / analytics.length : 0;
    const avgTransactions =
      analytics.length > 0 ? totalTransactions / analytics.length : 0;

    return res.json({
      success: true,
      data: {
        period,
        year,
        analytics,
        summary: {
          totalRevenue,
          totalTransactions,
          avgRevenuePerPeriod: avgRevenue,
          avgTransactionsPerPeriod: avgTransactions,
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
