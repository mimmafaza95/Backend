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
import pLimit from "p-limit";
import JournalVoucher from "../../models/JournalVoucher.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import VendorRegion from "../../models/VendorRegion.js";
import FinanceService from "../../services/FinanceService.js";
import CollectorCollection from "../../models/CollectorCollection.js";
import WithdrawalRequest from "../../models/WithdrawalRequest.js";
import Notification from "../../models/Notification.js";
import SocketIo from "../../helper/Socket-io.js";
import UserPermissions from "../../models/UserPermissions.js";
import { isIspAccess } from "../../helper/ispScope.js";

export const calculateBalanceMetrics = async (vendorIds) => {
  const ids = vendorIds || [];
  const idsIn = ids.length ? { [Op.in]: ids } : { [Op.in]: [] };

  const getBalance = ids.length
    ? await Vendor.findAll({
        where: { id: { [Op.in]: ids } },
        attributes: ["balance", "balance_pending", "id"],
      })
    : [];

  const now = DateTime.now().setZone("Asia/Jakarta");
  const monthYear = now.toFormat("yyyy-MM");
  const startOfMonth = now.startOf("month").toFormat("yyyy-MM-dd HH:mm:ss");
  const endOfMonth = now.endOf("month").toFormat("yyyy-MM-dd HH:mm:ss");

  let [countMember, income, countIncome, receivable, countReceivable] =
    await Promise.all([
      Member.count({
        include: {
          model: Vendor,
          where: { id: idsIn },
          required: true,
        },
      }),
      HistoryPayment.sum("totalAmount", {
        where: {
          monthYear: monthYear,
          status: "SUCCESS",
          vendorId: idsIn,
        },
      }),
      HistoryPayment.count({
        where: {
          monthYear: monthYear,
          status: "SUCCESS",
          vendorId: idsIn,
        },
      }),
      HistoryPayment.sum("totalAmount", {
        where: {
          monthYear: monthYear,
          status: { [Op.not]: "SUCCESS" },
          vendorId: idsIn,
        },
      }),
      HistoryPayment.count({
        where: {
          monthYear: monthYear,
          status: { [Op.not]: "SUCCESS" },
          vendorId: idsIn,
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
      vendorId: idsIn,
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
        vendorId: idsIn,
      },
    }),
    CollectorCollection.sum("amount", {
      where: {
        vendorId: idsIn,
        status: { [Op.ne]: 3 }, // Not Verified
      },
    }),
    HistoryPayment.findOne({
      where: {
        vendorId: idsIn,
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

  return {
    balanceShow: true,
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
  };
};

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

    const vendors = await Vendor.findAll({
      where: whereVendor,
      attributes: ["id"],
      raw: true,
    });

    const data = await calculateBalanceMetrics(vendors.map((v) => v.id));
    return res.json({ success: true, data });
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

const ACTIVITY_RESOURCE_RULES = [
  [/\/task\/replay/, "Balasan Tugas"],
  [/\/task\/checklist/, "Checklist Tugas"],
  [/\/task\/attachment/, "Lampiran Tugas"],
  [/\/task\/mention/, "Menyebut Tugas"],
  [/\/task\/(update_user|create_user|delete_user)/, "Penugasan Tugas"],
  [/\/task\/group_/, "Grup Tugas"],
  [/\/status_task/, "Status Tugas"],
  [/\/history_payment/, "Transaksi"],
  [/\/payment_settings/, "Pengaturan Pembayaran"],
  [/\/map_module_items/, "Item Modul Peta"],
  [/\/map_modules/, "Modul Peta"],
  [/\/alert_config/, "Konfigurasi Alert"],
  [/\/custom_widget/, "Widget Dashboard"],
  [/\/dashboard_widgets/, "Tata Letak Dashboard"],
  [/\/chart_of_account/, "COA"],
  [/\/message_template/, "Template Pesan"],
  [/\/radius\/server_ips/, "Server RADIUS"],
  [/\/withdraw/, "Penarikan Dana"],
  [/\/member/, "Pelanggan"],
  [/\/customer/, "Pelanggan"],
  [/\/mitra/, "Mitra"],
  [/\/user/, "Staff"],
  [/\/role/, "Role"],
  [/\/package/, "Paket"],
  [/\/tax/, "Pajak"],
  [/\/discount/, "Diskon"],
  [/\/region/, "Wilayah"],
  [/\/odp/, "ODP"],
  [/\/journal/, "Jurnal"],
  [/\/billing/, "Tagihan"],
  [/\/profile/, "Profil"],
  [/\/smtp/, "SMTP"],
  [/\/monitoring/, "Monitoring"],
  [/\/whatsapp/, "WhatsApp"],
  [/\/mikrotik/, "MikroTik"],
  [/\/radius/, "RADIUS"],
  [/\/landing\/team/, "Tim Landing Page"],
  [/\/landing\/content/, "Konten Landing Page"],
  [/\/landing\/gallery/, "Galeri Landing Page"],
  [/\/live_chat/, "Live Chat"],
];

const SENSITIVE_ACTIVITY_KEY =
  /(pass(word)?|token|secret|otp|pin|credential|authorization|cookie|session|signature|private|api[-_]?key)/i;
const FILE_ACTIVITY_KEY = /(base64|image|logo|photo|file|document|attachment)/i;

const escapeActivityHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const sanitizeActivityValue = (value, depth = 0, seen = new WeakSet()) => {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    return value.length > 300 ? `${value.slice(0, 300)}...` : value;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "object") return String(value);
  if (seen.has(value)) return "[circular]";
  if (depth >= 5) return "[deep]";
  seen.add(value);
  if (Buffer.isBuffer(value)) return `[binary ${value.length} bytes]`;
  if (Array.isArray(value)) {
    return value
      .slice(0, 20)
      .map((item) => sanitizeActivityValue(item, depth + 1, seen));
  }
  const result = {};
  Object.entries(value).slice(0, 50).forEach(([key, item]) => {
    if (SENSITIVE_ACTIVITY_KEY.test(key) || FILE_ACTIVITY_KEY.test(key)) {
      result[key] = "[redacted]";
      return;
    }
    result[key] = sanitizeActivityValue(item, depth + 1, seen);
  });
  return result;
};

const activityPath = (req) => {
  const original = (req.originalUrl || req.url || "").split("?")[0];
  const index = original.indexOf("/isp/");
  if (index >= 0) return original.slice(index + 5);
  return req.path || "/";
};

const activityLabel = (path) => {
  const rule = ACTIVITY_RESOURCE_RULES.find(([pattern]) => pattern.test(path));
  if (rule) return rule[1];
  const segment = path.split("/").filter(Boolean)[0] || "Data";
  return segment
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

const activityAction = (method, path) => {
  if (method === "DELETE" || /\/delete/.test(path)) {
    return { verb: "Hapus", action: "delete", severity: "danger", icon: "bi bi-trash-fill" };
  }
  if (/change_suspend|\/suspend/.test(path)) {
    return { verb: "Tangguhkan", action: "suspend", severity: "warning", icon: "bi bi-pause-circle-fill" };
  }
  if (/change_disable|\/disable/.test(path)) {
    return { verb: "Nonaktifkan", action: "disable", severity: "warning", icon: "bi bi-x-circle-fill" };
  }
  if (/change_isolir|\/isolir/.test(path)) {
    return { verb: "Isolir", action: "isolir", severity: "warning", icon: "bi bi-slash-circle-fill" };
  }
  if (/\/approve/.test(path)) {
    return { verb: "Setujui", action: "approve", severity: "success", icon: "bi bi-check-circle-fill" };
  }
  if (/\/reject/.test(path)) {
    return { verb: "Tolak", action: "reject", severity: "warning", icon: "bi bi-x-circle-fill" };
  }
  if (/\/toggle/.test(path)) {
    return { verb: "Ubah Status", action: "toggle", severity: "info", icon: "bi bi-toggle-on" };
  }
  if (/reorder|positions/.test(path)) {
    return { verb: "Urutkan", action: "reorder", severity: "info", icon: "bi bi-list-ol" };
  }
  if (/\/send|send_|\/message/.test(path)) {
    return { verb: "Kirim", action: "send", severity: "info", icon: "bi bi-send-fill" };
  }
  if (/bulk_|upload_excel|import/.test(path)) {
    return { verb: "Impor", action: "import", severity: "success", icon: "bi bi-upload" };
  }
  if (/\/create|\/add|\/submit|\/register/.test(path)) {
    return { verb: "Tambah", action: "create", severity: "success", icon: "bi bi-plus-circle-fill" };
  }
  if (/update|save|edit|assign|status|config|layout|location|reset_password/.test(path) || method === "PUT" || method === "PATCH") {
    return { verb: "Ubah", action: "update", severity: "info", icon: "bi bi-pencil-fill" };
  }
  if (method === "POST") {
    return { verb: "Tambah", action: "create", severity: "success", icon: "bi bi-plus-circle-fill" };
  }
  return { verb: "Ubah", action: "update", severity: "info", icon: "bi bi-pencil-fill" };
};

const activityDetail = (req) => {
  const candidates = [
    req.params?.id,
    req.body?.name,
    req.body?.title,
    req.body?.email,
    req.body?.invoiceId,
    req.body?.vendorCode,
    req.body?.code,
  ];
  const value = candidates.find(
    (item) => item !== undefined && item !== null && typeof item !== "object" && String(item).trim(),
  );
  if (value === undefined) return "";
  const text = String(value).slice(0, 120);
  return ` <b>${escapeActivityHtml(text)}</b>`;
};

const shouldSkipActivityLog = (path) =>
  /\/test(?:_|\/|$)/i.test(path) ||
  /\/report\//i.test(path) ||
  /\/notification\/read/i.test(path) ||
  /\/task\/mark_as_read/i.test(path);

const recordIspActivity = async (req, path, body, statusCode) => {
  const actorId = req.userChildId || req.userId;
  if (!actorId) return;
  const actor = escapeActivityHtml(req.name || req.email || "Pengguna");
  const label = activityLabel(path);
  const action = activityAction(req.method, path);
  const payload = JSON.stringify({
    statusCode,
    body: sanitizeActivityValue(req.body || {}),
    params: sanitizeActivityValue(req.params || {}),
    query: sanitizeActivityValue(req.query || {}),
  }).slice(0, 20000);

  await LogActivity.create({
    title: `${action.verb} ${label}`,
    logType: "isp_mutation",
    method: req.method,
    payload,
    action: action.action,
    icon: action.icon,
    severity: action.severity,
    message: `<b>${actor}</b> telah ${escapeActivityHtml(action.verb.toLowerCase())} ${escapeActivityHtml(label.toLowerCase())}${activityDetail(req)}`,
    userId: actorId,
    vendorId: req.vendorId || null,
  });
};

export const ispActivityLogger = (req, res, next) => {
  const originalJson = res.json.bind(res);
  const originalSend = res.send.bind(res);
  let captured = false;

  const capture = (body) => {
    if (captured) return;
    captured = true;
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return;
    const path = activityPath(req);
    if (shouldSkipActivityLog(path)) return;
    if (res.statusCode < 200 || res.statusCode >= 300) return;
    if (body && typeof body === "object") {
      if (body.success === false || body.success === 0) return;
      if (body.status === "failed" || body.status === "error" || body.error) return;
    }
    setImmediate(() => {
      recordIspActivity(req, path, body, res.statusCode).catch((error) => {
        console.log("ispActivityLogger", error?.message || error);
      });
    });
  };

  res.json = (body) => {
    capture(body);
    return originalJson(body);
  };
  res.send = (body) => {
    capture(body);
    return originalSend(body);
  };

  return next();
};

export const ActivityList = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = null } = req.query;
    const accessibleUserIds = [req.userChildId || req.userId]
      .filter(Boolean)
      .map(Number)
      .filter(Number.isFinite);

    if (!req.userChildId && req.userId) {
      const childUsers = await Users.findAll({
        where: { userId: req.userId },
        attributes: ["id"],
        raw: true,
      });
      childUsers.forEach((child) => accessibleUserIds.push(Number(child.id)));

      if (req.role === "isp") {
        const mitras = await CompanyInformation.findAll({
          where: { ispId: req.userId },
          attributes: ["userId"],
          raw: true,
        });
        const mitraIds = mitras
          .map((mitra) => Number(mitra.userId))
          .filter(Number.isFinite);
        if (mitraIds.length) {
          accessibleUserIds.push(...mitraIds);
          const mitraStaff = await Users.findAll({
            where: { userId: { [Op.in]: mitraIds } },
            attributes: ["id"],
            raw: true,
          });
          mitraStaff.forEach((staff) => accessibleUserIds.push(Number(staff.id)));
        }
      }
    }

    const whereCondition = {
      userId: {
        [Op.in]: accessibleUserIds.length ? [...new Set(accessibleUserIds)] : [0],
      },
    };

    if (search) {
      whereCondition[Op.or] = [
        { title: { [Op.like]: `%${search}%` } },
        { message: { [Op.like]: `%${search}%` } },
      ];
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

    // Reload per vendor (scope pemilik): sisi ISP → pelanggan milik ISP;
    // sisi mitra → pelanggan milik mitra itu sendiri.
    const limit = pLimit(5);

    const targets = vendors.filter((v) => v.vendorMikrotikId);

    const results = await Promise.allSettled(
      targets.map((v) =>
        limit(() =>
          updateResourceMikrotik({
            mikrotikId: v.vendorMikrotikId,
            vendorId: v.id,
            timeout: 10000,
          }),
        ),
      ),
    );

    return res.json({
      success: true,
      skipped: 0,
      data: results.map((r) => (r.status === "fulfilled" ? r.value : r.reason)),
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

const MIN_WITHDRAW = 25000;
const WITHDRAW_FEE = 1000;

const getMitraBalance = async (userId) => {
  const vendors = await Vendor.findAll({ where: { userId }, attributes: ["balance", "balance_pending"], raw: true });
  const balance = vendors.reduce((sum, v) => sum + Number(v.balance || 0), 0);
  const pending = vendors.reduce((sum, v) => sum + Number(v.balance_pending || 0), 0);
  return { balance, pending };
};

export const getWithdrawBalance = async (req, res) => {
  try {
    const { balance, pending } = await getMitraBalance(req.userId);
    return res.json({ success: true, data: { balance, pending } });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const createWithdrawal = async (req, res) => {
  try {
    if (await isIspAccess(req)) {
      return res.status(403).json({ success: false, message: "Pengajuan penarikan hanya untuk mitra" });
    }

    const { amount, note, vendorId } = req.body;
    const nominal = Number(amount) || 0;
    if (!nominal) {
      return res.status(400).json({ success: false, message: "Nominal wajib di isi" });
    }
    if (nominal < MIN_WITHDRAW) {
      return res.status(400).json({ success: false, message: `Nominal minimal Rp ${MIN_WITHDRAW.toLocaleString("id-ID")}` });
    }

    const rekening = await RekeningVendor.findOne({ where: { userId: req.userId } });
    if (!rekening?.accountNumber || rekening.accountNumber === "-") {
      return res.status(400).json({ success: false, message: "Silakan isi rekening terlebih dahulu" });
    }

    const vendor = await Vendor.findOne({
      where: vendorId ? { id: vendorId, userId: req.userId } : { userId: req.userId },
    });
    if (!vendor) {
      return res.status(400).json({ success: false, message: "Data saldo tidak ditemukan" });
    }
    if (nominal > Number(vendor.balance || 0)) {
      return res.status(400).json({ success: false, message: "Nominal tidak boleh melebihi saldo Anda" });
    }

    await vendor.update({ balance: Number(vendor.balance || 0) - nominal });

    const request = await WithdrawalRequest.create({
      userId: req.userId,
      vendorId: vendor.id,
      amount: nominal,
      adminFee: WITHDRAW_FEE,
      bankName: rekening.bank,
      accountNumber: rekening.accountNumber,
      accountName: rekening.name,
      status: "PENDING",
      note: note || null,
    });

    // Notifikasi realtime ke user dengan hak akses menu Riwayat Transaksi
    try {
      const mitraUser = await Users.findByPk(req.userId, { attributes: ["name"], raw: true });
      const mitraName = mitraUser?.name || "Mitra";
      const amountLabel = `Rp ${nominal.toLocaleString("id-ID")}`;
      const destLabel = `${rekening.bank} ${rekening.accountNumber} a.n. ${rekening.name}`;

      // Kandidat penerima: akun ISP (role isp) + staff milik akun ISP
      const ispOwnerIds = (await Users.findAll({ where: { role: "isp" }, attributes: ["id"], raw: true })).map((u) => u.id);
      const scopeIds = ispOwnerIds.length ? ispOwnerIds : [0];
      const candidates = await Users.findAll({
        where: {
          [Op.or]: [{ id: { [Op.in]: scopeIds } }, { userId: { [Op.in]: scopeIds } }],
        },
        attributes: ["id", "name"],
        raw: true,
      });

      // Filter: hanya yang punya permission transaction_view
      const permRows = await UserPermissions.findAll({
        where: { name: { [Op.like]: "%transaction_view%" } },
        attributes: ["userId"],
        raw: true,
      });
      const allowedIds = new Set(permRows.map((p) => p.userId));
      const recipients = candidates.filter((u) => allowedIds.has(u.id));

      for (const recipient of recipients) {
        await Notification.create({
          title: "Request Penarikan Dana",
          description: `${mitraName} meminta penarikan ${amountLabel} ke ${destLabel}`,
          slug: "withdraw-request",
          payload: JSON.stringify({ requestId: request.id, amount: nominal, mitraName }),
          route: "/setting/withdrawal",
          userId: recipient.id,
        });
        SocketIo.sendToUser(recipient.id, `notification_${recipient.id}`, {
          title: "Request Penarikan Dana",
          mitraName,
          amount: nominal,
          requestId: request.id,
        });
      }
      if (recipients.length) {
        await sendNotifUser(
          recipients.map((u) => u.id),
          {
            icon: "success",
            title: "Request Penarikan Dana",
            message: `${mitraName} meminta penarikan ${amountLabel} ke ${destLabel}`,
            type: "notif",
            url: "/setting/withdrawal",
          },
        );
      }
    } catch (notifError) {
      console.error("Gagal kirim notifikasi withdraw ke ISP:", notifError.message);
    }

    return res.json({ success: true, message: "Pengajuan penarikan berhasil dikirim", data: request });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const getWithdrawalList = async (req, res) => {
  try {
    const isIsp = await isIspAccess(req);
    const where = isIsp ? {} : { userId: req.userId };

    const rows = await WithdrawalRequest.findAll({ where, order: [["createdAt", "DESC"]], raw: true });

    const userIds = [...new Set(rows.map((r) => r.userId))];
    const users = userIds.length
      ? await Users.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ["id", "name", "email"], raw: true })
      : [];
    const nameMap = Object.fromEntries(users.map((u) => [u.id, u.name]));

    return res.json({ success: true, data: rows.map((r) => ({ ...r, mitraName: nameMap[r.userId] || null })) });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString(), data: [] });
  }
};

export const pendingWithdrawRequestSummary = async (req, res) => {
  try {
    if (!(await isIspAccess(req))) {
      return res.json({ success: true, data: { count: 0, total: 0, latest: [] } });
    }

    const pending = await WithdrawalRequest.findAll({ where: { status: "PENDING" }, order: [["createdAt", "DESC"]], raw: true });
    const total = pending.reduce((sum, r) => sum + (r.amount || 0), 0);

    const latest = pending.slice(0, 5);
    const userIds = [...new Set(latest.map((r) => r.userId))];
    const users = userIds.length
      ? await Users.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ["id", "name"], raw: true })
      : [];
    const nameMap = Object.fromEntries(users.map((u) => [u.id, u.name]));

    // Ringkasan saldo semua mitra milik ISP (saldo tersedia; pengajuan sudah dipotong saat request)
    const mitras = await CompanyInformation.findAll({
      where: { ispId: req.userId },
      attributes: ["userId"],
      raw: true,
    });
    const mitraUserIds = [...new Set(mitras.map((m) => m.userId).filter(Boolean))];
    const balanceRows = mitraUserIds.length
      ? await Vendor.findAll({
          where: { userId: { [Op.in]: mitraUserIds } },
          attributes: ["balance"],
          raw: true,
        })
      : [];
    const mitraBalance = balanceRows.reduce((sum, v) => sum + Number(v.balance || 0), 0);

    return res.json({
      success: true,
      data: {
        count: pending.length,
        total,
        latest: latest.map((r) => ({ ...r, mitraName: nameMap[r.userId] || null })),
        mitraBalance,
        mitraCount: mitraUserIds.length,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const updateWithdrawalStatus = async (req, res) => {
  try {
    if (!(await isIspAccess(req))) {
      return res.status(403).json({ success: false, message: "Akses ditolak" });
    }

    const { id } = req.params;
    const { status, note } = req.body;
    if (!["APPROVED", "REJECTED"].includes(status)) {
      return res.status(400).json({ success: false, message: "Status tidak valid" });
    }

    const request = await WithdrawalRequest.findByPk(id);
    if (!request) {
      return res.status(404).json({ success: false, message: "Data penarikan tidak ditemukan" });
    }

    await request.update({
      status,
      note: note ?? request.note,
      reviewedBy: req.userId,
      reviewedAt: new Date(),
    });

    if (status === "REJECTED") {
      const vendor = await Vendor.findOne({ where: { userId: request.userId } });
      if (vendor) {
        await vendor.update({ balance: Number(vendor.balance || 0) + Number(request.amount || 0) });
      }
    }

    return res.json({ success: true, message: `Penarikan berhasil di ${status === "APPROVED" ? "setujui" : "tolak"}` });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};
