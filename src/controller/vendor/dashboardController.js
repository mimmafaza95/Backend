import * as Sentry from "@sentry/node";
import Vendor from "../../models/Vendor.js";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import { DateTime } from "luxon";
import LogActivity from "../../models/LogActivity.js";
import { col, fn, Op, Sequelize } from "sequelize";
import {
  generateInvoiceVendor,
  createJournalData,
} from "../../helper/HelperAll.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import Users from "../../models/Users.js";
import { sendNotifUser } from "../../helper/WebPush.js";
import { updateResourceMikrotik } from "../../services/polling/mikrotikUser.js";

export const getBalanceSummary = async (req, res) => {
  try {
    const mikrotikId = req.query.mikrotikId;
    let whereVendor = {
      userId: req.userId,
    };

    if (mikrotikId && mikrotikId != "0" && mikrotikId != 0) {
      whereVendor = {
        vendorMikrotikId: Number(mikrotikId),
      };
    }

    // return res.json(whereMikrotik)
    const getBalance = await Vendor.findAll({
      where: whereVendor,
      attributes: ["balance", "id"],
    });

    let balanceShow = true;

    const now = DateTime.now().setZone("Asia/Jakarta");
    const monthYear = now.toFormat("yyyy-MM");
    const startOfMonth = now.startOf("month").toFormat("yyyy-MM-dd HH:mm:ss");
    const endOfMonth = now.endOf("month").toFormat("yyyy-MM-dd HH:mm:ss");

    let [countMember, income, countIncome, receivable, countReceivable] =
      await Promise.all([
        Member.count({
          include: {
            model: Vendor,
            where: whereVendor,
            required: true,
          },
        }),
        HistoryPayment.sum("totalAmount", {
          where: {
            monthYear: monthYear,
            status: "SUCCESS",
            vendorId: {
              [Op.in]: getBalance.map((item) => item.id),
            },
          },
        }),
        HistoryPayment.count({
          where: {
            monthYear: monthYear,
            status: "SUCCESS",
            vendorId: {
              [Op.in]: getBalance.map((item) => item.id),
            },
          },
        }),
        HistoryPayment.sum("totalAmount", {
          where: {
            monthYear: monthYear,
            status: { [Op.not]: "SUCCESS" },
            vendorId: {
              [Op.in]: getBalance.map((item) => item.id),
            },
          },
        }),
        HistoryPayment.count({
          where: {
            monthYear: monthYear,
            status: { [Op.not]: "SUCCESS" },
            vendorId: {
              [Op.in]: getBalance.map((item) => item.id),
            },
          },
        }),
      ]);

    let whereSales = {
      where: {
        status: "SUCCESS",
        paymentType: {
          [Op.in]: [
            "purchase_voucher_generator",
            "generate_voucher_reseller",
            "purchase_voucher",
          ],
        },
        createdAt: {
          [Op.between]: [startOfMonth, endOfMonth],
        },
        vendorId: {
          [Op.in]: getBalance.map((item) => item.id),
        },
      },
    };

    let [voucherSales, countVoucherSales, lastMonthIncome] = await Promise.all([
      HistoryPayment.findOne({
        attributes: [
          [
            Sequelize.fn("SUM", Sequelize.literal("totalAmount - adminFee")),
            "totalSales",
          ],
        ],
        ...whereSales,
        raw: true,
      }),
      HistoryPayment.count(whereSales),
      HistoryPayment.sum("totalAmount", {
        where: {
          monthYear: now.minus({ months: 1 }).toFormat("yyyy-MM"),
          status: "SUCCESS",
          vendorId: {
            [Op.in]: getBalance.map((item) => item.id),
          },
        },
      }),
    ]);

    let type;
    let percentage;
    if (lastMonthIncome) {
      income = income || 0;
      if (income > lastMonthIncome) {
        type = "up";
      } else {
        type = "down";
      }
      percentage = ((income - lastMonthIncome) / lastMonthIncome) * 100;
    }

    return res.json({
      success: true,
      data: {
        balanceShow,
        balance: getBalance.reduce((sum, h) => sum + (h.balance || 0), 0),
        totalMember: countMember,
        income: {
          type: type,
          percentage: percentage,
          now: income,
        },
        receivable: receivable || 0,
        countIncome: countIncome || 0,
        countReceivable: countReceivable || 0,
        voucherSales: voucherSales?.["totalSales"] || 0,
        countVoucherSales: countVoucherSales || 0,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(401).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const ActivityList = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = null } = req.query;

    let whereCondition = {
      userId: req["userChildId"] ? req.userChildId : req.userId,
    };

    if (search) {
      whereCondition = {
        userId: req.userId,
        [Op.or]: {
          title: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    const activitys = await LogActivity.findAndCountAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    return res.json({
      success: true,
      data: activitys,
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

export const requestWithdraw = async (req, res) => {
  try {
    let { amount, mikrotikId } = req.body;

    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: Number(mikrotikId),
      },
    });

    if (!amount) {
      return res.json({
        success: false,
        message: "Nominal wajib di isi",
      });
    }

    if (amount < 25000) {
      return res.json({
        success: false,
        message: "Nominal tidak boleh kurang dari Rp 25.000",
      });
    }

    const rekening = await Vendor.findOne({
      include: {
        model: Users,
      },
      where: {
        id: getVendor.id,
      },
    });

    const getUser = await Users.findOne({
      where: {
        id: req.userId,
      },
      raw: true,
      nest: true,
    });

    if (amount > rekening.balance) {
      return res.json({
        success: false,
        message: "Nominal tidak boleh lebih dari nilai saldo anda",
      });
    }

    if (rekening) {
      const invoiceId = generateInvoiceVendor();
      const adminFee = 1000;

      await Vendor.update(
        {
          balance: rekening.balance - amount,
        },
        {
          where: {
            id: getVendor.id,
          },
        },
      );

      const createHistory = await HistoryPayment.create({
        invoiceId: invoiceId,
        title: "Penarikan Dana",
        name: getUser.name,
        status: "PENDING",
        paymentType: "withdraw",
        paymentMethod: "Transfer",
        amount: amount - adminFee,
        totalAmount: amount,
        vendorId: getVendor.id,
        adminFee: adminFee,
        userId: req.userId,
      });

      await createJournalData(
        createHistory,
        getVendor.id,
        "WD",
        "105",
        "202", // coaRevenue for WD usually Hutang Vendor / Saldo
        "out",
      );

      const message = {
        icon: "success",
        title: `Request Penarikan Dana`,
        message: `${rekening.user.name} Meminta penarikan dana.`,
        type: "notif",
        isStore: false,
        store: [],
      };

      await sendNotifUser([1], message);

      return res.json({
        success: true,
        message: "Permintaan berhasil di kirim",
        data: createHistory,
      });
    } else {
      return res.json({
        success: false,
        message: "Rekening belum di tambahkan",
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error?.["response"] ? error.response.data : error.toString(),
    });
  }
};

export const historyWithdraw = async (req, res) => {
  const {
    search = "",
    page = 1,
    pageSize = 10,
    sortKey = "createdAt",
    sortOrder = "DESC",
    status = "",
  } = req.query;
  try {
    let whereCondition = {
      userId: req.userId,
      paymentType: "withdraw",
    };

    if (search) {
      whereCondition = {
        userId: req.userId,
        paymentType: "withdraw",
        [Op.or]: {
          invoiceId: {
            [Op.like]: `%${search}%`,
          },
          title: {
            [Op.like]: `%${search}%`,
          },
          paymentMethod: {
            [Op.like]: `%${search}%`,
          },
          amount: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    if (status) {
      whereCondition["status"] = status;
    }

    const getHistory = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      order: [[sortKey, sortOrder]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    return res.json({
      success: true,
      data: getHistory,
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

export const withdrawHistoryDetail = async (req, res) => {
  try {
    const historyId = req.params.id;

    const hisotry = await HistoryPayment.findOne({
      where: {
        invoiceId: historyId,
        paymentType: "withdraw",
      },
    });

    return res.json({
      success: true,
      data: hisotry,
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

export const getDiagram = async (req, res) => {
  try {
    const { searchYear = null, mikrotikId } = req.query;

    let whereVendor = {
      userId: req.userId,
    };

    if (Number(mikrotikId) && Number(mikrotikId) != 0) {
      whereVendor["vendorMikrotikId"] = mikrotikId;
    }

    let getVendor = await Vendor.findAll({
      where: whereVendor,
      attributes: ["id"],
      raw: true,
      nest: true,
    });

    let year = new Date().getFullYear();
    if (searchYear) {
      year = searchYear;
    }

    let whereVendorId = {
      vendorId: {
        [Op.in]: getVendor.map((item) => item.id),
      },
    };

    const historyPromise = HistoryPayment.findAll({
      where: {
        status: "SUCCESS",
        paymentType: "payment_subscription",
        monthYear: {
          [Op.like]: `${year}-%`,
        },
      },
      attributes: ["amount", "monthYear", "adminFee"],
      include: [
        {
          model: Member,
          where: whereVendorId,
          required: true,
          attributes: [],
        },
      ],
      raw: true,
      nest: true,
    });

    const startOfYear = DateTime.fromObject({ year: Number(year) })
      .startOf("year")
      .toFormat("yyyy-MM-dd HH:mm:ss");
    const endOfYear = DateTime.fromObject({ year: Number(year) })
      .endOf("year")
      .toFormat("yyyy-MM-dd HH:mm:ss");

    const historyPurchaseVoucherPromise = HistoryPayment.findAll({
      where: {
        status: "SUCCESS",
        paymentType: {
          [Op.in]: ["purchase_voucher_generator", "generate_voucher_reseller"],
        },
        createdAt: {
          [Op.between]: [startOfYear, endOfYear],
        },
        vendorId: {
          [Op.in]: getVendor.map((item) => item.id),
        },
      },
      attributes: ["amount", "createdAt", "adminFee"],
      raw: true,
      nest: true,
    });

    const historyPurchaseVouchersPromise = HistoryPayment.findAll({
      where: {
        status: "SUCCESS",
        paymentType: {
          [Op.in]: ["purchase_voucher"],
        },
        createdAt: {
          [Op.between]: [startOfYear, endOfYear],
        },
        vendorId: {
          [Op.in]: getVendor.map((item) => item.id),
        },
      },
      attributes: ["amount", "createdAt", "adminFee"],
      raw: true,
      nest: true,
    });

    const getDeivceExpiredPromise = WhatsappModule.count({
      where: {
        userId: req.userId,
        deviceType: "wiku",
        status: 0,
      },
    });

    const [
      history,
      historyPurchaseVoucher,
      historyPurchaseVouchers,
      getDeivceExpired,
    ] = await Promise.all([
      historyPromise,
      historyPurchaseVoucherPromise,
      historyPurchaseVouchersPromise,
      getDeivceExpiredPromise,
    ]);

    let dataBulan = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    let dataBulanVoucher = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < history.length; i++) {
      let replaceYear = history[i].monthYear.replace(`${year}-`, "");
      dataBulan[Number(replaceYear) - 1] += history[i].amount;
    }

    for (let i = 0; i < historyPurchaseVoucher.length; i++) {
      let getMonths = new Date(historyPurchaseVoucher[i].createdAt).getMonth();
      dataBulanVoucher[getMonths] += parseFloat(
        historyPurchaseVoucher[i].amount,
      );
    }

    for (let i = 0; i < historyPurchaseVouchers.length; i++) {
      let getMonths = new Date(historyPurchaseVouchers[i].createdAt).getMonth();
      dataBulanVoucher[getMonths] +=
        historyPurchaseVouchers[i].amount - historyPurchaseVouchers[i].adminFee;
    }

    return res.json({
      success: true,
      data: dataBulan,
      date: new Date().getMonth(),
      deviceExpired: getDeivceExpired,
      dataBulanVoucher,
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

export const getResourceMikrotik = async (req, res) => {
  try {
    const vendors = await Vendor.findAll({
      where: {
        userId: req.userId,
      },
      raw: true,
    });

    for (let i = 0; i < vendors.length; i++) {
      const element = vendors[i];
      if (element.vendorMikrotikId) {
        await updateResourceMikrotik({
          mikrotikId: element.vendorMikrotikId,
          vendorId: element.id,
        });
      }
    }

    return res.json({
      success: true,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Gagal mengambil resource MikroTik",
    });
  }
};
