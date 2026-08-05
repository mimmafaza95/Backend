import * as Sentry from "@sentry/node";
import bcrypt from "bcryptjs";
import Vendor from "../../models/Vendor.js";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import { DateTime } from "luxon";
import LogActivity from "../../models/LogActivity.js";
import { fn, col, Op, Sequelize } from "sequelize";
import {
  generateInvoiceVendor,
  generateJournalNumber,
} from "../../helper/HelperAll.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import Users from "../../models/Users.js";
import { sendNotifUser } from "../../helper/WebPush.js";
import { updateResourceMikrotik } from "../../services/polling/mikrotikUser.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import AiDashboardService from "../../services/AiDashboardService.js";
import InventoryItem from "../../models/InventoryItem.js";
import InventoryStock from "../../models/InventoryStock.js";
import InventoryMutation from "../../models/InventoryMutation.js";
import VendorRegion from "../../models/VendorRegion.js";
import FinanceService from "../../services/FinanceService.js";
import CollectorCollection from "../../models/CollectorCollection.js";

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
    // return res.json(whereMikrotik)
    const getBalance = await Vendor.findAll({
      where: whereVendor,
      attributes: ["balance", "balance_pending", "id"],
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

    let [voucherSales, countVoucherSales, lastMonthIncome, totalInField, pendingSettlement] = await Promise.all([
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
      CollectorCollection.sum("amount", {
        where: {
          vendorId: {
            [Op.in]: getBalance.map((item) => item.id),
          },
          status: { [Op.ne]: 3 }, // Not Verified
        },
      }),
      HistoryPayment.findOne({
        where: {
          vendorId: { [Op.in]: getBalance.map((item) => item.id) },
          status: "SUCCESS",
          isSettled: false,
          approveBy: "system",
          paymentType: "payment_subscription",
        },
        attributes: [
          [fn("SUM", col("totalAmount")), "totalAmount"],
          [fn("COUNT", col("id")), "totalCount"],
        ],
        raw: true,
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
        balancePending: getBalance.reduce(
          (sum, h) => sum + (h.balance_pending || 0),
          0,
        ),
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
        totalInField: totalInField,
        pendingSettlement: {
          totalAmount: Number(pendingSettlement?.totalAmount || 0),
          totalCount: Number(pendingSettlement?.totalCount || 0),
        },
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
    let { amount, mikrotikId, pin } = req.body;

    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: Number(mikrotikId),
      },
    });

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const getRekening = await RekeningVendor.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (!getRekening) {
      return res.json({
        success: false,
        message: "Rekening belum di tambahkan",
      });
    }

    if (!getRekening.transactionPin) {
      return res.json({
        success: false,
        message:
          "PIN Transaksi belum di atur. Silahkan atur PIN di menu pengaturan pembayaran.",
      });
    }

    if (!pin) {
      return res.json({
        success: false,
        message: "PIN Transaksi wajib di isi",
      });
    }

    const comparePin = await bcrypt.compare(
      pin.toString(),
      getRekening.transactionPin,
    );
    if (!comparePin) {
      return res.json({
        success: false,
        message: "PIN Transaksi salah",
      });
    }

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

    const getUser = await Users.findOne({
      where: {
        id: req.userId,
      },
      raw: true,
      nest: true,
    });

    if (!getVendor) {
      return res.json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    if (amount > getVendor.balance) {
      return res.json({
        success: false,
        message: "Nominal tidak boleh lebih dari nilai saldo anda",
      });
    }

    const invoiceId = `WD-${generateInvoiceVendor()}`;
    const adminFee = 1000;

    await Vendor.update(
      {
        balance: getVendor.balance - amount,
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
      amount: amount,
      totalAmount: amount,
      vendorId: getVendor.id,
      adminFee: adminFee,
      userId: req.userId,
    });

    const createJournal = await JournalVoucher.create({
      number: `WD-${generateJournalNumber()}`,
      transactionType: "WD",
      transactionTypeName: "Penarikan Dana",
      referenceTable: "history_payment",
      referenceId: createHistory.id,
      invoiceId: createHistory.invoiceId,
      usedFor: "transfer",
      transDate: DateTime.now()
        .setZone(getCompany.timeZone || "Asia/Jakarta")
        .toFormat("yyyy-MM-dd"),
      totalDebit: createHistory.amount,
      totalCredit: createHistory.amount,
      description: "Penarikan Dana",
      vendorId: getVendor.id,
      journalVersion: true,
    });

    const detailJournal = [
      {
        journalVoucherId: createJournal.id,
        coaId: "101",
        debit: createHistory.amount - adminFee,
        credit: 0,
        amountType: "DEBIT",
        description: "Penerimaan dari saldo penarikan",
      },
      {
        journalVoucherId: createJournal.id,
        coaId: "105",
        credit: createHistory.amount,
        debit: 0,
        amountType: "CREDIT",
        description: "Penarikan dari saldo",
      },
      {
        journalVoucherId: createJournal.id,
        coaId: "413",
        debit: adminFee,
        credit: 0,
        amountType: "DEBIT",
        description: "Biaya admin penarikan",
      },
    ];

    const coaNumbers = [...new Set(detailJournal.map((i) => i.coaId))];
    const coaList = await ChartOfAccount.findAll({
      where: { accountNo: { [Op.in]: coaNumbers } },
    });

    const journalDetails = detailJournal.map((item) => {
      const coa = coaList.find((coa) => coa.accountNo === item.coaId);
      return {
        ...item,
        chartOfAccountId: coa.id,
      };
    });

    await JournalVoucherDetail.bulkCreate(journalDetails);

    const message = {
      icon: "success",
      title: `Request Penarikan Dana`,
      message: `${getUser.name} Meminta penarikan dana.`,
      type: "notif",
      isStore: false,
      store: [],
    };

    sendNotifUser([1], message);

    return res.json({
      success: true,
      message: "Permintaan berhasil di kirim",
      data: createHistory,
    });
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

export const pendingWithdrawSummary = async (req, res) => {
  try {
    const vendors = await Vendor.findAll({
      where: { userId: req.userId },
      attributes: ["id", "vendorMikrotikId"],
      raw: true,
    });

    const vendorIds = vendors.map((v) => v.id);

    const pendingData = await HistoryPayment.findAll({
      where: {
        paymentType: "withdraw",
        status: "PENDING",
        vendorId: { [Op.in]: vendorIds },
      },
      attributes: [
        "vendorId",
        [fn("SUM", col("totalAmount")), "totalPending"],
        [fn("COUNT", col("id")), "totalCount"],
      ],
      group: ["vendorId"],
      raw: true,
    });

    // Map vendorId -> mikrotikId for frontend convenience
    const result = {};
    for (const vendor of vendors) {
      const found = pendingData.find((p) => p.vendorId === vendor.id);
      result[vendor.vendorMikrotikId] = {
        vendorId: vendor.id,
        totalPending: found ? Number(found.totalPending) : 0,
        totalCount: found ? Number(found.totalCount) : 0,
      };
    }

    return res.json({
      success: true,
      data: result,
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
        status: 1,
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

const parseStatus = (status) => {
  switch (status) {
    case "SUCCESS":
      return "Berhasil";
    case "FAILED":
      return "Gagal";
    case "PENDING":
      return "Pending";
    case "CANCEL":
      return "Dibatalkan";
    default:
      return status;
  }
};

export const getAiAdvice = async (req, res) => {
  try {
    const { category, mikrotikId } = req.query;
    let whereVendor = { userId: req.userId };

    if (mikrotikId && mikrotikId != "0" && mikrotikId != 0) {
      whereVendor = { vendorMikrotikId: Number(mikrotikId) };
    }

    const getBalance = await Vendor.findAll({
      where: whereVendor,
      attributes: ["balance", "balance_pending", "id"],
    });

    const companyInfo = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const now = DateTime.now().setZone("Asia/Jakarta");
    const monthYear = now.toFormat("yyyy-MM");
    const startOfMonth = now.startOf("month").toFormat("yyyy-MM-dd HH:mm:ss");
    const endOfMonth = now.endOf("month").toFormat("yyyy-MM-dd HH:mm:ss");

    let adviceData = {};

    switch (category) {
      case "member":
        const members = await Member.findAll({
          include: [
            { model: Vendor, where: whereVendor, required: true },
            { model: VendorRegion, as: "vendorRegion", attributes: ["name"] },
          ],
          attributes: ["status", "isolir", "isConnected", "price"],
        });

        const formattedMembers = members.map((m) => {
          let kondisi = "";
          if (m.isolir) {
            kondisi = "Ter-Isolir (Belum Bayar)";
          } else if (m.status === 0) {
            kondisi = "Non-Aktif (Disable Mikrotik)";
          } else {
            kondisi = m.isConnected
              ? "Aktif & Terhubung (WiFi ON)"
              : "Aktif but Diskonek (WiFi OFF)";
          }

          return {
            status_pelanggan: kondisi,
            harga_paket: m.price,
            wilayah: m.vendorRegion?.name || "Tidak ada wilayah",
          };
        });

        const activeCount = members.filter(
          (m) => m.status === 1 && !m.isolir,
        ).length;
        const isolirCount = members.filter((m) => m.isolir).length;
        const disableCount = members.filter((m) => m.status === 0).length;

        adviceData = {
          total: formattedMembers.length,
          aktif_lancar: activeCount,
          ter_isolir: isolirCount,
          mikrotik_disable: disableCount,
          data: formattedMembers,
        };
        break;

      case "transaction":
        const transStats = await HistoryPayment.findAll({
          where: {
            vendorId: { [Op.in]: getBalance.map((v) => v.id) },
            monthYear: now.toFormat("yyyy-MM"),
          },
          attributes: [
            "status",
            [fn("COUNT", col("id")), "count"],
            [fn("SUM", col("totalAmount")), "total"],
          ],
          group: ["status"],
        });

        // Group and sum by parsed status to ensure no duplicates for AI
        const aggregated = transStats.reduce((acc, t) => {
          const status = parseStatus(t.status || "PENDING");
          if (!acc[status]) {
            acc[status] = { count: 0, total: 0 };
          }
          acc[status].count += parseInt(t.dataValues.count || 0);
          acc[status].total += parseFloat(t.dataValues.total || 0);
          return acc;
        }, {});

        const detailTransaksi = Object.entries(aggregated).map(
          ([status, vals]) => ({
            status_pembayaran: status,
            jumlah_invoice: vals.count,
            total_nominal: new Intl.NumberFormat("id-ID", {
              style: "currency",
              currency: "IDR",
              maximumFractionDigits: 0,
            }).format(vals.total),
          }),
        );

        adviceData = {
          periode: now.setLocale("id").toFormat("MMMM yyyy"),
          ringkasan: detailTransaksi,
          catatan:
            "Analisis performa penagihan dan pembayaran pelanggan bulan ini berdasarkan status invoice.",
        };
        break;

      case "inventory":
        const stockStats = await InventoryStock.findAll({
          where: { companyId: companyInfo.id },
          attributes: [
            "status",
            "condition",
            [fn("COUNT", col("id")), "count"],
          ],
          group: ["status", "condition"],
        });
        const lowStocks = await InventoryItem.findAll({
          where: { companyId: companyInfo.id },
          include: [{ model: InventoryStock, as: "stocks" }],
        });
        adviceData = { stockStats, itemCount: lowStocks.length };
        break;

      case "journal":
        const journals = await JournalVoucher.findAll({
          where: {
            vendorId: { [Op.in]: getBalance.map((v) => v.id) },
            transDate: {
              [Op.between]: [
                now.startOf("month").toFormat("yyyy-MM-dd"),
                now.endOf("month").toFormat("yyyy-MM-dd"),
              ],
            },
          },
          limit: 10,
          order: [["transDate", "DESC"]],
          include: [
            {
              model: JournalVoucherDetail,
              include: [{ model: ChartOfAccount, attributes: ["accountName"] }],
            },
          ],
        });

        const listJurnal = journals.map((j) => ({
          tanggal: DateTime.fromISO(j.transDate).toFormat("dd LLL yyyy"),
          nomor_buk: j.number,
          keterangan: j.description,
          total_nilai: new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(
            j.journal_voucher_details.reduce(
              (sum, d) => sum + parseFloat(d.debit || 0),
              0,
            ),
          ),
        }));

        adviceData = {
          periode: now.setLocale("id").toFormat("MMMM yyyy"),
          data_jurnal_terakhir: listJurnal,
          catatan:
            "Berikan ringkasan aktivitas penjurnalan terakhir dan pastikan tidak ada kejanggalan pada pencatatan.",
        };
        break;

      case "profit_loss":
        const startOfThisMonth = now.startOf("month").toFormat("yyyy-MM-dd");
        const endOfThisMonth = now.endOf("month").toFormat("yyyy-MM-dd");
        const vendorIds = getBalance.map((v) => v.id);

        const { summary } = await FinanceService.getProfitLossData(
          startOfThisMonth,
          endOfThisMonth,
          vendorIds,
        );

        const formatCurrencyAdv = (val) =>
          new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(val || 0);

        adviceData = {
          periode: now.setLocale("id").toFormat("MMMM yyyy"),
          data: [
            {
              label: "Total Pendapatan",
              nilai: formatCurrencyAdv(summary.totalPendapatan),
            },
            {
              label: "Total Beban",
              nilai: formatCurrencyAdv(summary.totalBeban),
            },
            {
              label: "Laba/Rugi Bersih",
              nilai: formatCurrencyAdv(summary.labaRugiBersih),
            },
          ],
          catatan:
            "Gunakan data ini untuk memberikan analisis performa keuangan bulan ini.",
        };
        break;

      case "cash_flow":
        const startOfThisMonthCF = now.startOf("month").toFormat("yyyy-MM-dd");
        const endOfThisMonthCF = now.endOf("month").toFormat("yyyy-MM-dd");
        const vendorIdsCF = getBalance.map((v) => v.id);

        const { summary: summaryCF } = await FinanceService.getCashFlowData(
          startOfThisMonthCF,
          endOfThisMonthCF,
          vendorIdsCF,
        );

        const formatCurrencyCF = (val) =>
          new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(val || 0);

        adviceData = {
          periode: now.setLocale("id").toFormat("MMMM yyyy"),
          data: [
            {
              label: "Saldo Awal",
              nilai: formatCurrencyCF(summaryCF.saldoAwal),
            },
            {
              label: "Arus Kas Operasi",
              nilai: formatCurrencyCF(summaryCF.operasiNet),
            },
            {
              label: "Arus Kas Investasi",
              nilai: formatCurrencyCF(summaryCF.investasiNet),
            },
            {
              label: "Arus Kas Pendanaan",
              nilai: formatCurrencyCF(summaryCF.pendanaanNet),
            },
            {
              label: "Arus Kas Bersih",
              nilai: formatCurrencyCF(summaryCF.arusKasBersih),
            },
            {
              label: "Saldo Akhir",
              nilai: formatCurrencyCF(summaryCF.saldoAkhir),
            },
          ],
          catatan:
            "Analisis perubahan kas ini untuk memberi saran likuiditas bisnis.",
        };
        break;

      case "balance_sheet":
        const startOfThisMonthBS = now.startOf("month").toFormat("yyyy-MM-dd");
        const endOfThisMonthBS = now.endOf("month").toFormat("yyyy-MM-dd");
        const vendorIdsBS = getBalance.map((v) => v.id);

        const { summary: summaryBS } = await FinanceService.getBalanceSheetData(
          startOfThisMonthBS,
          endOfThisMonthBS,
          vendorIdsBS,
        );

        const formatCurrencyBS = (val) =>
          new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(val || 0);

        adviceData = {
          periode: now.setLocale("id").toFormat("MMMM yyyy"),
          data: [
            {
              label: "Total Aset",
              nilai: formatCurrencyBS(summaryBS.totalAsset),
            },
            {
              label: "Total Kewajiban",
              nilai: formatCurrencyBS(summaryBS.totalLiability),
            },
            {
              label: "Total Ekuitas",
              nilai: formatCurrencyBS(summaryBS.totalEquity),
            },
            {
              label: "Status Keseimbangan",
              nilai: summaryBS.isBalanced
                ? "Seimbang (Balanced)"
                : "Tidak Seimbang",
            },
          ],
          catatan:
            "Analisis rasio antara aset, utang, dan modal untuk melihat kesehatan jangka panjang.",
        };
        break;

      case "mutation":
        const startOfThisMonthM = now.startOf("month").toFormat("yyyy-MM-dd");
        const endOfThisMonthM = now.endOf("month").toFormat("yyyy-MM-dd");
        const vendorIdsM = getBalance.map((v) => v.id);

        const { details: detailsM, summary: summaryM } =
          await FinanceService.getMutationData(
            startOfThisMonthM,
            endOfThisMonthM,
            vendorIdsM,
          );
        const formatCurrencyM = (val) =>
          new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(val || 0);

        adviceData = {
          periode: now.setLocale("id").toFormat("MMMM yyyy"),
          ringkasan: {
            total_saldo_awal: formatCurrencyM(summaryM.totalSaldoAwal),
            total_uang_masuk: formatCurrencyM(summaryM.totalMasuk),
            total_uang_keluar: formatCurrencyM(summaryM.totalKeluar),
            total_saldo_akhir: formatCurrencyM(summaryM.totalSaldoAkhir),
          },
          detail_per_akun: detailsM.map((d) => ({
            nama_akun: d.accountName,
            saldo_awal: formatCurrencyM(d.saldoAwal),
            masuk: formatCurrencyM(d.masuk),
            keluar: formatCurrencyM(d.keluar),
            saldo_akhir: formatCurrencyM(d.saldoAkhir),
          })),
          catatan:
            "Analisis aliran uang masuk dan keluar di setiap rekening bank dan kas perusahaan.",
        };
        break;

      default: // summary
        let [countMember, income, receivable] = await Promise.all([
          Member.count({
            include: { model: Vendor, where: whereVendor, required: true },
          }),
          HistoryPayment.sum("totalAmount", {
            where: {
              monthYear,
              status: "SUCCESS",
              vendorId: { [Op.in]: getBalance.map((v) => v.id) },
            },
          }),
          HistoryPayment.sum("totalAmount", {
            where: {
              monthYear,
              status: { [Op.not]: "SUCCESS" },
              vendorId: { [Op.in]: getBalance.map((v) => v.id) },
            },
          }),
        ]);

        adviceData = {
          income: { now: income || 0 },
          receivable: receivable || 0,
          totalMember: countMember,
          balance: getBalance.reduce((sum, h) => sum + (h.balance || 0), 0),
        };
    }

    const advice = await AiDashboardService.generateAdvice(
      adviceData,
      category || "summary",
      companyInfo?.name || "ISP",
    );

    return res.json({ success: true, data: advice });
  } catch (error) {
    console.error("Error get AI advice:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
