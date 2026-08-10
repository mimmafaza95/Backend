import * as Sentry from "@sentry/node";
import HistoryPayment from "../../models/HistoryPayment.js";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { DateTime } from "luxon";
import {
  createJournalPaymentSubs,
  decryptData,
  generateInvoiceIDCustomer,
  sendNotification,
} from "../../helper/HelperAll.js";
import { RouterOSAPI } from "node-routeros";
import RekeningVendor from "../../models/RekeningVendor.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import LogActivity from "../../models/LogActivity.js";
import Vendor from "../../models/Vendor.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import Package from "../../models/Package.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import { isolateCustomer } from "../../helper/HelperAll.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorBilling from "../../models/VendorBilling.js";
import HistoryPaymentDetail from "../../models/HistoryPaymentDetail.js";
import CollectorCollection from "../../models/CollectorCollection.js";
import TaxMasters from "../../models/TaxModule.js";
import { sendNotifUser } from "../../helper/WebPush.js";
import { createJobsWhatsappBroadcast } from "../../helper/job/jobWhatsappBot.js";
import UserPermissions from "../../models/UserPermissions.js";
import VendorPackage from "../../models/VendorPackage.js";
import AccountList from "../../models/AccountList.js";
import MemberAttachment from "../../models/MemberAttachment.js";
import VendorRegion from "../../models/VendorRegion.js";
import VendorOdp from "../../models/vendorOdp.js";
import MemberBandwidthUsage from "../../models/MemberBandwidthUsage.js";
import DiscountMasters from "../../models/DiscountMasters.js";
import ApicoTemplateService from "../../helper/ApicoTemplateService.js";
import axios from "axios";
import { Op, fn, col, Sequelize } from "sequelize"; // Ensure Op is imported if not already
import db from "../../config/database.js";

const buildOrderClause = (sortKey, sortOrder, defaultBillingDate) => {
  // Jika sortKey mengandung titik (.), berarti sorting dari tabel relasi
  if (sortKey.includes(".")) {
    const parts = sortKey.split(".");

    // Handle nested association (e.g., 'member.billingDate', 'approveByUser.name')
    if (parts.length === 2) {
      const [association, column] = parts;

      // Map association name ke Model sesuai dengan include di controller
      const modelMap = {
        member: Member,
        approveByUser: Users,
        discount_master: DiscountMasters,
      };

      const model = modelMap[association];
      if (model) {
        if (association === "member") {
          // Special handling for billing and intervals to match UI display (calculateDay)
          if (column === "billingDate") {
            return [
              [
                Sequelize.literal(
                  `CAST(COALESCE(NULLIF(\`member\`.\`billingDate\`, ''), ${defaultBillingDate || 1}) AS UNSIGNED)`,
                ),
                sortOrder,
              ],
            ];
          }
          if (column === "dueDateInterval") {
            return [
              [
                Sequelize.literal(
                  `DAY(DATE_ADD(STR_TO_DATE(CONCAT(\`history_payment\`.\`monthYear\`, '-01'), '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(\`member\`.\`billingDate\`, ''), ${defaultBillingDate || 1}) AS SIGNED) - 1 + CAST(COALESCE(\`member\`.\`dueDateInterval\`, 0) AS SIGNED)) DAY))`,
                ),
                sortOrder,
              ],
            ];
          }
          if (column === "isolirInterval") {
            return [
              [
                Sequelize.literal(
                  `DAY(DATE_ADD(STR_TO_DATE(CONCAT(\`history_payment\`.\`monthYear\`, '-01'), '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(\`member\`.\`billingDate\`, ''), ${defaultBillingDate || 1}) AS SIGNED) - 1 + CAST(COALESCE(\`member\`.\`dueDateInterval\`, 0) AS SIGNED) + CAST(COALESCE(\`member\`.\`isolirInterval\`, 0) AS SIGNED)) DAY))`,
                ),
                sortOrder,
              ],
            ];
          }
        }

        // Jika association menggunakan alias (as), gunakan object dengan as
        if (association === "approveByUser") {
          return [[{ model: Users, as: "approveByUser" }, column, sortOrder]];
        }
        if (association === "discount_master") {
          return [
            [
              { model: DiscountMasters, as: "discount_master" },
              column,
              sortOrder,
            ],
          ];
        }
        return [[model, column, sortOrder]];
      }
    }

    // Handle deeper nested (e.g., 'member.user.name', 'member.tax_master.description')
    if (parts.length === 3) {
      const [association1, association2, column] = parts;

      if (association1 === "member") {
        // ✅ SOLUSI: Gunakan Sequelize.col() untuk nested associations
        // Format: `member.tax_master.description` atau `member->tax_master.description`
        const colPath = `${association1}.${association2}.${column}`;
        return [[Sequelize.col(colPath), sortOrder]];
      }
    }
  }

  // Default: sorting dari tabel utama (HistoryPayment)
  return [[sortKey, sortOrder]];
};

export const getHistoryPayment = async (req, res) => {
  const {
    search = "",
    page = null,
    pageSize = 10,
    sortKey = "createdAt",
    sortOrder = "DESC",
    filter = {
      key: "",
      value: "",
    },
    mikrotikId = "",
    status = "",
    date = null,
    paymentType = null,
    paymentMethod = "",
    approveBy = "",
    amountMin = null,
    amountMax = null,
    excludeType = null,
    isSettled = null,
    billingDate = null,
    dueDate = null,
    suspendDate = null,
    regionId = null,
  } = req.query;
  try {
    let whereMikrotik = {
      userId: req.userId,
    };

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req?.["userChildId"] || req.userId,
      },
      attributes: ["id", "mikrotikAccessList"],
    });

    if (getPermission?.mikrotikAccessList) {
      whereMikrotik["vendorMikrotikId"] = {
        [Op.in]: getPermission?.mikrotikAccessList
          .split(",")
          .map((item) => Number(item)),
      };
    }

    if (mikrotikId && mikrotikId != "Semua") {
      whereMikrotik["vendorMikrotikId"] = Number(mikrotikId);
    }

    const getVendor = await Vendor.findAll({
      where: whereMikrotik,
      attributes: ["id"],
    });

    let whereCondition = {
      vendorId: {
        [Op.in]: getVendor.map((item) => item.id),
      },
    };

    if (
      req.userChildId &&
      req.roleName !== "Full Admin" &&
      req.regionAccessList
    ) {
      whereCondition["$member.vendorRegionId$"] = {
        [Op.in]: req.regionAccessList.split(",").map((r) => r.trim()),
      };
    }

    const getVendorBilling = await VendorBilling.findOne({
      where: {
        userId: req.userId,
      },
      attributes: ["billingDate", "numberOfDaySuspend"],
    });

    if (search) {
      whereCondition = {
        vendorId: {
          [Op.in]: getVendor.map((item) => item.id),
        },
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
          payload: {
            [Op.like]: `%${search}%`,
          },
          name: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    if (status) {
      whereCondition["status"] = status;
    }

    const currentMonthYear = DateTime.now().toFormat("yyyy-MM");
    const defaultBillingDate = getVendorBilling?.billingDate || 1;

    if (billingDate) {
      if (typeof billingDate === "string" && billingDate.includes("_")) {
        const [start, end] = billingDate.split("_").map(Number);
        if (start <= end) {
          whereCondition["$member.billingDate$"] = {
            [Op.between]: [start, end],
          };
        } else {
          whereCondition["$member.billingDate$"] = {
            [Op.or]: [{ [Op.gte]: start }, { [Op.lte]: end }],
          };
        }
      } else {
        whereCondition["$member.billingDate$"] = billingDate;
      }
    }

    if (dueDate) {
      whereCondition[Op.and] = whereCondition[Op.and] || [];
      const dueDateLiteral = Sequelize.literal(
        `DAY(DATE_ADD(STR_TO_DATE(CONCAT(\`history_payment\`.\`monthYear\`, '-01'), '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(\`member\`.\`billingDate\`, ''), ${defaultBillingDate}) AS SIGNED) - 1 + CAST(COALESCE(\`member\`.\`dueDateInterval\`, 0) AS SIGNED)) DAY))`,
      );

      if (typeof dueDate === "string" && dueDate.includes("_")) {
        const [start, end] = dueDate.split("_").map(Number);
        if (start <= end) {
          whereCondition[Op.and].push(
            Sequelize.where(dueDateLiteral, { [Op.between]: [start, end] }),
          );
        } else {
          whereCondition[Op.and].push({
            [Op.or]: [
              Sequelize.where(dueDateLiteral, { [Op.gte]: start }),
              Sequelize.where(dueDateLiteral, { [Op.lte]: end }),
            ],
          });
        }
      } else {
        whereCondition[Op.and].push(Sequelize.where(dueDateLiteral, dueDate));
      }
    }

    if (suspendDate) {
      whereCondition[Op.and] = whereCondition[Op.and] || [];
      const suspendDateLiteral = Sequelize.literal(
        `DAY(DATE_ADD(STR_TO_DATE(CONCAT(\`history_payment\`.\`monthYear\`, '-01'), '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(\`member\`.\`billingDate\`, ''), ${defaultBillingDate}) AS SIGNED) - 1 + CAST(COALESCE(\`member\`.\`dueDateInterval\`, 0) AS SIGNED) + CAST(COALESCE(\`member\`.\`isolirInterval\`, 0) AS SIGNED)) DAY))`,
      );

      if (typeof suspendDate === "string" && suspendDate.includes("_")) {
        const [start, end] = suspendDate.split("_").map(Number);
        if (start <= end) {
          whereCondition[Op.and].push(
            Sequelize.where(suspendDateLiteral, { [Op.between]: [start, end] }),
          );
        } else {
          whereCondition[Op.and].push({
            [Op.or]: [
              Sequelize.where(suspendDateLiteral, { [Op.gte]: start }),
              Sequelize.where(suspendDateLiteral, { [Op.lte]: end }),
            ],
          });
        }
      } else {
        whereCondition[Op.and].push(
          Sequelize.where(suspendDateLiteral, suspendDate),
        );
      }
    }

    if (filter["key"] && filter["value"]) {
      whereCondition[filter["key"]] = filter["value"];
    }

    if (date) {
      // Frontend mengirim format YYYY-MM langsung (bukan ISO string)
      // Ambil nilai pertama dan terakhir dari array (selectionMode="range")
      const dateArray = Array.isArray(req.query.date)
        ? req.query.date
        : [req.query.date];
      const startDate = dateArray[0]; // format: "YYYY-MM"
      const endDate = dateArray[dateArray.length - 1]; // format: "YYYY-MM"
      whereCondition["monthYear"] = {
        [Op.gte]: startDate,
        [Op.lte]: endDate,
      };
    }

    if (paymentType) {
      whereCondition["paymentType"] = paymentType;
    }

    if (excludeType) {
      whereCondition["paymentType"] = {
        [Op.not]: excludeType,
      };
    }

    if (isSettled !== null) {
      whereCondition["isSettled"] = isSettled === "true" || isSettled === true;
    }

    // If a chartOfAccountId filter is provided for payment method
    let chartOfAccountFilter = null;
    if (paymentMethod) {
      chartOfAccountFilter = Number(paymentMethod);
    }

    if (approveBy) {
      if (approveBy === "manual_system") {
        whereCondition["approveBy"] = "manual_system";
      } else {
        whereCondition["approveBy"] = approveBy;
      }
    }

    if (regionId) {
      whereCondition["$member.vendorRegionId$"] = Number(regionId);
    }

    if (amountMin && amountMax) {
      whereCondition["amount"] = {
        [Op.gte]: Number(amountMin),
        [Op.lte]: Number(amountMax),
      };
    } else if (amountMin) {
      whereCondition["amount"] = {
        [Op.gte]: Number(amountMin),
      };
    } else if (amountMax) {
      whereCondition["amount"] = {
        [Op.lte]: Number(amountMax),
      };
    }

    let allWhere = {
      where: whereCondition,
      subQuery: false, // ✅ Tambahkan ini untuk menghindari subquery
      include: [
        {
          model: Member,
          required:
            sortKey.includes("member.") ||
            billingDate ||
            dueDate ||
            suspendDate ||
            (req.userChildId &&
              req.roleName !== "Full Admin" &&
              req.regionAccessList)
              ? true
              : false,
          include: [
            {
              model: Users,
              required: sortKey.includes("member.user.") ? true : false,
              attributes: ["imageProfile", "id", "name", "email"],
            },
            {
              model: TaxMasters,
              as: "tax_master",
              required: sortKey.includes("member.tax_master.") ? true : false,
            },
            {
              model: VendorPackage,
              as: "vendor_package",
              required: sortKey.includes("member.vendor_package.")
                ? true
                : false,
            },
            {
              model: VendorRegion,
              as: "vendorRegion",
              required: sortKey.includes("member.vendorRegion.") ? true : false,
            },
            {
              model: VendorOdp,
              as: "vendor_odp",
              required: sortKey.includes("member.vendor_odp.") ? true : false,
            },
          ],
        },
        {
          model: HistoryPaymentDetail,
        },
        {
          model: Vendor,
          include: [
            {
              model: CompanyInformation,
              attributes: ["vendorLogo"],
              include: [
                {
                  model: Users,
                  include: [
                    {
                      model: VendorBilling,
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          model: Users,
          as: "approveByUser",
        },
        {
          model: DiscountMasters,
          as: "discount_master",
          required: false,
        },
        {
          model: AccountList,
          as: "voucher",
          required: false,
        },
      ],
      order: buildOrderClause(
        sortKey,
        sortOrder,
        getVendorBilling?.billingDate,
      ),
    };

    console.log(
      buildOrderClause(sortKey, sortOrder, getVendorBilling?.billingDate),
      "ini hasil order",
    );

    // If chartOfAccountId filter is provided, we need to filter through JournalVoucher
    if (chartOfAccountFilter) {
      // First get the history payment IDs that have the specific chartOfAccountId
      const journalVouchers = await JournalVoucher.findAll({
        where: {
          referenceTable: "history_payment",
        },
        include: [
          {
            model: JournalVoucherDetail,
            required: true,
            where: {
              chartOfAccountId: chartOfAccountFilter,
            },
          },
        ],
        attributes: ["referenceId"],
      });

      const historyPaymentIds = journalVouchers
        .map((jv) => jv.referenceId)
        .filter((id) => id != null);

      if (historyPaymentIds.length > 0) {
        whereCondition["id"] = {
          [Op.in]: historyPaymentIds,
        };
      } else {
        // No matching records, return empty
        whereCondition["id"] = {
          [Op.in]: [],
        };
      }
    }

    if (page != null) {
      allWhere["limit"] = Number(pageSize);
      allWhere["offset"] = (Number(page) - 1) * Number(pageSize);
    }

    allWhere.distinct = true;
    let getHistory = await HistoryPayment.findAndCountAll(allWhere);

    // Calculate Recap Data based on filtered IDs or whereCondition
    let recapWhere = { ...whereCondition };

    let recapData = [];
    if (
      search ||
      paymentMethod ||
      mikrotikId ||
      status ||
      amountMin ||
      amountMax ||
      date ||
      approveBy ||
      billingDate ||
      dueDate ||
      suspendDate
    ) {
      recapData = await HistoryPayment.findAll({
        where: recapWhere,
        include: [
          {
            model: Member,
            attributes: [], // We only need it for filtering
            required: billingDate || dueDate || suspendDate ? true : false,
          },
        ],
        attributes: [
          "status",
          [
            Sequelize.literal(
              "SUM(`history_payment`.`totalAmount` + COALESCE(`history_payment`.`adminFee`, 0) + COALESCE(`history_payment`.`uniqueCode`, 0))",
            ),
            "totalAmount",
          ],
          [
            Sequelize.fn("COUNT", Sequelize.col("history_payment.id")),
            "totalCount",
          ],
        ],
        group: ["status"],
        raw: true,
      });
    }

    for (let i = 0; i < getHistory.rows.length; i++) {
      if (!getHistory.rows[i].dataValues.member?.billingDate) {
        if (getHistory.rows[i].dataValues.member) {
          getHistory.rows[i].dataValues.member.dataValues.billingDate =
            getVendorBilling.billingDate;
        }
      }
      const monthYear = getHistory.rows[i].dataValues["monthYear"]; // e.g. "2025-11"
      const day = String(
        getHistory.rows[i].dataValues["member"]?.["billingDate"] ||
          getVendorBilling.billingDate,
      ).padStart(2, "0");
      const dateString = `${monthYear}-${day}`;

      const suspendDays =
        getHistory.rows[i].dataValues["member"]?.["dueDateInterval"] ??
        getVendorBilling.numberOfDaySuspend;

      getHistory.rows[i].dataValues["numberOfDaySuspend"] = DateTime.fromISO(
        dateString,
      )
        .setLocale("id")
        .plus({ days: Number(suspendDays) })
        .toFormat("dd MMMM");

      const isolirDays =
        getHistory.rows[i].dataValues["member"]?.["isolirInterval"] ?? 0;
      getHistory.rows[i].dataValues["expired_date"] = DateTime.fromISO(
        dateString,
      )
        .setLocale("id")
        .plus({ days: Number(suspendDays) + Number(isolirDays) })
        .toFormat("dd MMMM");

      getHistory.rows[i].dataValues["lasmMonthYearView"] = null;
      getHistory.rows[i].dataValues["monthYearView"] = DateTime.fromISO(
        getHistory.rows[i].dataValues["monthYear"],
      )
        .setLocale("id")
        .toFormat("MMMM yyyy");
      const dates = DateTime.now().setZone("Asia/Jakarta").toFormat("yyyy-MM");
      getHistory.rows[i].dataValues["showConfirm"] = false;
      if (
        dates == getHistory.rows[i].monthYear &&
        getHistory.rows[i].dataValues["status"] !== "SUCCESS"
      ) {
        getHistory.rows[i].dataValues["showConfirm"] = true;
      }
      if (getHistory.rows[i].dataValues["referencePayment"]) {
        let idPay = getHistory.rows[i].dataValues["referencePayment"]
          .split(",")
          .map((item) => Number(item));
        let cekBefore = await HistoryPayment.findAll({
          where: {
            id: {
              [Op.in]: idPay,
            },
          },
          attributes: [
            "invoiceId",
            "id",
            "paymentUrl",
            "monthYear",
            "status",
            "memberId",
            "referencePayment",
            "amount",
          ],
          order: [["createdAt", "DESC"]],
          raw: true,
          nest: true,
        });

        if (cekBefore.length > 0) {
          getHistory.rows[i].dataValues["lasmMonthYearView"] = DateTime.fromISO(
            cekBefore[0]?.["monthYear"],
          )
            .setLocale("id")
            .toFormat("MMMM yyyy");
        }
      }
    }

    return res.json({
      success: true,
      data: getHistory,
      recap: recapData,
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

export const pendingSettlementSummary = async (req, res) => {
  try {
    const vendors = await Vendor.findAll({
      where: { userId: req.userId },
      attributes: ["id", "vendorMikrotikId"],
      raw: true,
    });

    const vendorIds = vendors.map((v) => v.id);

    const pendingData = await HistoryPayment.findAll({
      where: {
        vendorId: { [Op.in]: vendorIds },
        status: "SUCCESS",
        isSettled: false,
        approveBy: "system",
        paymentType: "payment_subscription",
      },
      attributes: [
        "vendorId",
        [fn("SUM", col("totalAmount")), "totalAmount"],
        [fn("COUNT", col("id")), "totalCount"],
      ],
      group: ["vendorId"],
      raw: true,
    });

    const result = {};
    for (const vendor of vendors) {
      const found = pendingData.find((p) => p.vendorId === vendor.id);
      result[vendor.vendorMikrotikId] = {
        vendorId: vendor.id,
        totalAmount: found ? Number(found.totalAmount) : 0,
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

// Get payment method filter options from ChartOfAccount with type Aset
export const getPaymentMethodFilter = async (req, res) => {
  try {
    const getVendor = await Vendor.findAll({
      where: {
        userId: req.userId,
      },
      attributes: ["id"],
    });

    // Get ChartOfAccount with type Aset that have related JournalVoucher
    const chartOfAccounts = await ChartOfAccount.findAll({
      where: {
        userId: {
          [Op.or]: [req.userId, null],
        },
        accountType: "Aset",
      },
      attributes: ["id", "accountNo", "accountName"],
      include: [
        {
          model: JournalVoucherDetail,
          required: true,
          attributes: [],
          include: [
            {
              model: JournalVoucher,
              required: true,
              attributes: [],
              where: {
                vendorId: {
                  [Op.in]: getVendor.map((item) => item.id),
                },
              },
            },
          ],
        },
      ],
      group: ["chart_of_account.id"],
    });

    return res.json({
      success: true,
      data: chartOfAccounts,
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

// Get user list filter options
export const getUserListFilter = async (req, res) => {
  try {
    // If user has userChildId, only return that specific user
    if (req.userChildId) {
      const user = await Users.findOne({
        where: {
          id: req.userChildId,
        },
        attributes: ["id", "name", "email"],
      });

      return res.json({
        success: true,
        data: user ? [user] : [],
      });
    }

    // Otherwise return all users under this userId
    const users = await Users.findAll({
      where: {
        userId: req.userId,
      },
      attributes: ["id", "name", "email"],
      include: {
        model: UserPermissions,
        required: true,
        attributes: [],
      },
      order: [["name", "ASC"]],
    });

    return res.json({
      success: true,
      data: users,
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

export const getHistoryPaymentByMember = async (req, res) => {
  const {
    search = "",
    page = null,
    pageSize = 10,
    sortKey = "createdAt",
    sortOrder = "DESC",
    filter = {
      key: "",
      value: "",
    },
    mikrotikId = "",
    status = "",
    date = null,
    paymentType = null,
  } = req.query;
  try {
    const memberId = Number(req.params.memberId);
    let whereMikrotik = {
      userId: req.userId,
    };

    if (mikrotikId && mikrotikId != "Semua") {
      whereMikrotik["vendorMikrotikId"] = Number(mikrotikId);
    }

    const getVendor = await Vendor.findAll({
      where: {
        userId: req.userId,
      },
      attributes: ["id"],
    });

    let whereCondition = {
      memberId: memberId,
      vendorId: {
        [Op.in]: getVendor.map((item) => item.id),
      },
    };

    if (
      req.userChildId &&
      req.roleName !== "Full Admin" &&
      req.regionAccessList
    ) {
      whereCondition["$member.vendorRegionId$"] = {
        [Op.in]: req.regionAccessList.split(","),
      };
    }

    if (search) {
      whereCondition = {
        memberId: memberId,
        vendorId: {
          [Op.in]: getVendor.map((item) => item.id),
        },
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
          payload: {
            [Op.like]: `%${search}%`,
          },
          name: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    if (status) {
      whereCondition["status"] = {
        [Op.in]: String(status).split(","),
      };
    }

    if (filter["key"] && filter["value"]) {
      whereCondition[filter["key"]] = filter["value"];
    }

    if (date) {
      // Frontend mengirim format YYYY-MM langsung (bukan ISO string)
      const dateArray = Array.isArray(req.query.date)
        ? req.query.date
        : [req.query.date];
      const startDate = dateArray[0]; // format: "YYYY-MM"
      const endDate = dateArray[dateArray.length - 1]; // format: "YYYY-MM"
      whereCondition["monthYear"] = {
        [Op.gte]: startDate,
        [Op.lte]: endDate,
      };
    }

    if (paymentType) {
      whereCondition["paymentType"] = paymentType;
    }

    let allWhere = {
      where: whereCondition,
      include: [
        {
          model: Member,
          required: true,
          include: {
            model: Users,
            required: false,
            attributes: ["imageProfile", "id", "name", "email"],
          },
        },
      ],
      order: [[sortKey, sortOrder]],
    };

    if (page != null) {
      allWhere["limit"] = Number(pageSize);
      allWhere["offset"] = (Number(page) - 1) * Number(pageSize);
    }
    let getHistory = await HistoryPayment.findAndCountAll(allWhere);

    for (let i = 0; i < getHistory.rows.length; i++) {
      getHistory.rows[i].dataValues["lasmMonthYearView"] = null;
      getHistory.rows[i].dataValues["monthYearView"] = DateTime.fromISO(
        getHistory.rows[i].dataValues["monthYear"],
      )
        .setLocale("id")
        .toFormat("MMMM yyyy");
      const dates = DateTime.now().setZone("Asia/Jakarta").toFormat("yyyy-MM");
      getHistory.rows[i].dataValues["showConfirm"] = false;
      if (
        dates == getHistory.rows[i].monthYear &&
        getHistory.rows[i].dataValues["status"] !== "SUCCESS"
      ) {
        getHistory.rows[i].dataValues["showConfirm"] = true;
      }
      if (getHistory.rows[i].dataValues["referencePayment"]) {
        let idPay = getHistory.rows[i].dataValues["referencePayment"]
          .split(",")
          .map((item) => Number(item));
        let cekBefore = await HistoryPayment.findAll({
          where: {
            id: {
              [Op.in]: idPay,
            },
          },
          attributes: [
            "invoiceId",
            "id",
            "paymentUrl",
            "monthYear",
            "status",
            "memberId",
            "referencePayment",
            "amount",
          ],
          order: [["createdAt", "DESC"]],
          raw: true,
          nest: true,
        });

        if (cekBefore.length > 0) {
          getHistory.rows[i].dataValues["lasmMonthYearView"] = DateTime.fromISO(
            cekBefore[0]?.["monthYear"],
          )
            .setLocale("id")
            .toFormat("MMMM yyyy");
        }
      }
    }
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

export const detailInvoice = async (req, res) => {
  const { invoiceId } = req.params;
  try {
    let allWhere = {
      where: {
        invoiceId: invoiceId,
      },
    };

    if (
      req.userChildId &&
      req.roleName !== "Full Admin" &&
      req.regionAccessList
    ) {
      allWhere.where["$member.vendorRegionId$"] = {
        [Op.in]: req.regionAccessList.split(","),
      };
    }
    allWhere.include = [
      {
        model: Member,
        required:
          req.userChildId &&
          req.roleName !== "Full Admin" &&
          req.regionAccessList
            ? true
            : false,
        include: [
          {
            model: Users,
            required: false,
            attributes: ["imageProfile", "id", "name", "email"],
          },
          {
            model: MemberAttachment,
            required: false,
          },
          {
            model: VendorRegion,
            as: "vendorRegion",
            required: false,
          },
          {
            model: MemberBandwidthUsage,
            required: false,
          },
          {
            model: TaxMasters,
            required: false,
          },
          {
            model: VendorOdp,
            required: false,
          },
        ],
      },
      {
        model: Vendor,
        include: [
          {
            model: CompanyInformation,
            attributes: ["vendorLogo"],
            include: [
              {
                model: Users,
                include: [
                  {
                    model: VendorBilling,
                  },
                ],
              },
            ],
          },
        ],
      },

      {
        model: AccountList,
        as: "voucher",
        required: false,
      },
      {
        model: HistoryPaymentDetail,
      },
    ];
    // return res.json(allWhere)
    let detailTrans = await HistoryPayment.findOne(allWhere);
    // return res.json(detailTrans)
    if (detailTrans) {
      detailTrans.dataValues["lasmMonthYearView"] = null;
      detailTrans.dataValues["monthYearView"] = DateTime.fromISO(
        detailTrans.dataValues["monthYear"],
      )
        .setLocale("id")
        .toFormat("MMMM yyyy");

      const getVendorBilling = await VendorBilling.findOne({
        where: {
          userId: req.userId,
        },
        attributes: ["billingDate", "numberOfDaySuspend"],
      });

      const day = String(
        detailTrans.dataValues["member"]?.["billingDate"] ||
          getVendorBilling.billingDate,
      ).padStart(2, "0");
      const dateString = `${detailTrans.dataValues["monthYear"]}-${day}`;

      const suspendDays =
        detailTrans.dataValues["member"]?.["dueDateInterval"] ??
        getVendorBilling.numberOfDaySuspend;

      detailTrans.dataValues["numberOfDaySuspend"] = DateTime.fromISO(
        dateString,
      )
        .setLocale("id")
        .plus({ days: Number(suspendDays) })
        .toFormat("dd MMMM yyyy");

      const isolirDays =
        detailTrans.dataValues["member"]?.["isolirInterval"] ?? 0;
      detailTrans.dataValues["expired_date"] = DateTime.fromISO(dateString)
        .setLocale("id")
        .plus({ days: Number(suspendDays) + Number(isolirDays) })
        .toFormat("dd MMMM yyyy");

      const dates = DateTime.now().setZone("Asia/Jakarta").toFormat("yyyy-MM");
      detailTrans.dataValues["showConfirm"] = false;
      if (
        dates == detailTrans.monthYear &&
        detailTrans.dataValues["status"] !== "SUCCESS"
      ) {
        detailTrans.dataValues["showConfirm"] = true;
      }
      if (detailTrans.dataValues["referencePayment"]) {
        let idPay = detailTrans.dataValues["referencePayment"]
          .split(",")
          .map((item) => Number(item));
        let cekBefore = await HistoryPayment.findAll({
          where: {
            id: {
              [Op.in]: idPay,
            },
          },
          attributes: [
            "invoiceId",
            "id",
            "paymentUrl",
            "monthYear",
            "status",
            "memberId",
            "referencePayment",
            "amount",
          ],
          order: [["createdAt", "DESC"]],
          raw: true,
          nest: true,
        });

        if (cekBefore.length > 0) {
          detailTrans.dataValues["lasmMonthYearView"] = DateTime.fromISO(
            cekBefore[0]?.["monthYear"],
          )
            .setLocale("id")
            .toFormat("MMMM yyyy");
        }
      }
    }
    return res.json({
      success: true,
      data: detailTrans,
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

export const getHistoryBalance = async (req, res) => {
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
      vendorId: req.vendorId,
      status: "SUCCESS",
      approveBy: "system",
    };

    const limit = pageSize ? Number(pageSize) : 10;
    const offset = page ? (Number(page) - 1) * limit : null;
    let getHistory = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      limit: limit || null,
      offset: offset,
      order: [[sortKey, sortOrder]],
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

export const createInvoice = async (req, res) => {
  let validateData = [];
  let {
    name = "",
    amount = 0,
    memberId = null,
    monthYear = null,
    createAll = false,
    cancelAll = false,
    skipDiscount = false,
    discountMasterId = null, // Custom discount untuk invoice ini
    previousInvoices = [], // List ID invoice sebelumnya yang akan digabung
  } = req.body;
  try {
    let dataValidate = { name, monthYear, amount };
    if (createAll) {
      dataValidate["name"] = null;
      dataValidate["amount"] = null;
    }

    if (amount < 10000 && !createAll) {
      validateData.push({
        message: "Jumlah minimal 10000",
        path: "amount",
      });
    }

    await HistoryPayment.build(dataValidate).validate();

    if (!monthYear) {
      validateData.push({
        message: "Tanggal wajib di isi",
        path: "monthYear",
      });
    }

    const getCompany = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const getVendor = await Vendor.findAll({
      where: {
        companyInformationId: getCompany.id,
      },
    });

    let monthsYears = DateTime.fromISO(monthYear)
      .setZone(getCompany.timeZone)
      .toFormat("yyyy-MM");
    let monthYearBefore = DateTime.fromISO(monthYear)
      .setZone(getCompany.timeZone)
      .minus({ month: 1 })
      .toFormat("yyyy-MM");
    // return res.json(monthYearBefore)
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    const [getRekening, getBilling] = await Promise.all([
      RekeningVendor.findOne({
        where: { userId: req.userId },
      }),
      VendorBilling.findOne({
        where: { userId: req.userId },
        attributes: ["isUniqueCode", "uniqueCodeMode"],
      }),
    ]);

    let defaultAdminFee = 0;
    if (getRekening) {
      defaultAdminFee = getRekening.customerAdminFee ?? 0;
    }

    const getMember = await Member.findByPk(memberId, {
      include: [DiscountMasters],
    });

    if (createAll) {
      const getHistory = await HistoryPayment.findAll({
        include: {
          model: Member,
          where: {
            vendorId: {
              [Op.in]: getVendor.map((item) => item.id),
            },
          },
          required: true,
        },
        where: {
          monthYear: monthsYears,
        },
      });
      // return res.json(getHistory)
      const getAllMember = await Member.findAll({
        where: {
          vendorId: {
            [Op.in]: getVendor.map((item) => item.id),
          },
          id: {
            [Op.notIn]: getHistory.map((item) => item.memberId),
          },
        },
        include: [
          {
            model: Users,
            required: true,
            attributes: ["name"],
          },
          {
            model: DiscountMasters, // Include Discount Masters
            required: false,
          },
        ],
      });

      for (let i = 0; i < getAllMember.length; i++) {
        const member = getAllMember[i];
        let arrearsAmount = 0;
        let referencePayment = null;

        if (cancelAll) {
          const lastSuccess = await HistoryPayment.findOne({
            where: { memberId: member.id, status: "SUCCESS" },
            order: [["monthYear", "DESC"]],
            attributes: ["monthYear"],
          });

          const monthYearFilter = lastSuccess
            ? { [Op.gt]: lastSuccess.monthYear, [Op.lt]: monthsYears }
            : { [Op.lt]: monthsYears };

          const unpaidInvoices = await HistoryPayment.findAll({
            where: {
              memberId: member.id,
              monthYear: monthYearFilter,
              status: { [Op.notIn]: ["SUCCESS"] },
            },
            order: [["monthYear", "DESC"]],
          });

          if (unpaidInvoices.length > 0) {
            arrearsAmount = parseFloat(member.price) * unpaidInvoices.length;
            referencePayment = unpaidInvoices[0].id;
            await HistoryPayment.update(
              { status: "CANCEL" },
              {
                where: {
                  memberId: member.id,
                  monthYear: monthYearFilter,
                  status: { [Op.notIn]: ["SUCCESS", "CANCEL"] },
                },
              },
            );
          }
        }

        // --- CALCULATE BASE TOTAL (Amount + Arrears - Discount + Tax) ---
        let basePrice = parseFloat(member.price);
        let discountAmount = 0;
        let taxAmount = 0;
        let historyDetail = [];

        // 1. Discount
        if (member.discountMasterId && member.discount_master) {
          const discount = member.discount_master;
          const discountStartDate = DateTime.fromISO(
            member.discountStartDate || "1970-01-01",
          );
          const invoiceDate = DateTime.fromISO(monthsYears + "-01");
          let isValid = true;
          if (invoiceDate < discountStartDate.startOf("month")) isValid = false;
          if (isValid) {
            if (
              discount.endDate &&
              invoiceDate > DateTime.fromISO(discount.endDate).endOf("month")
            )
              isValid = false;
            if (
              discount.durationMonths &&
              invoiceDate.diff(discountStartDate, "months").months >=
                discount.durationMonths
            )
              isValid = false;
          }

          if (isValid && discount.isActive) {
            discountAmount =
              discount.discountType === "percentage"
                ? basePrice * (parseFloat(discount.discountValue) / 100)
                : parseFloat(discount.discountValue);
            if (discountAmount > basePrice) discountAmount = basePrice;
            historyDetail.push({
              title: `Diskon: ${discount.name}`,
              amount: -discountAmount,
              description: discount.description,
              inclusiveTax: false,
              showInvoice: true,
            });
          }
        }

        let priceAfterDiscount = basePrice - discountAmount;
        if (priceAfterDiscount < 0) priceAfterDiscount = 0;
        let totalAmountWithoutFee = priceAfterDiscount;

        // 2. Tax
        if (member.taxable) {
          const getTax = await TaxMasters.findByPk(Number(member.taxMasterId));
          if (getTax) {
            const taxRate = getTax.percentage / 100;
            if (member.inclusiveTax) {
              taxAmount = +(
                priceAfterDiscount -
                priceAfterDiscount / (1 + taxRate)
              ).toFixed(2);
            } else {
              taxAmount = +(priceAfterDiscount * taxRate).toFixed(2);
              totalAmountWithoutFee += taxAmount;
            }
            historyDetail.push({
              title: member.inclusiveTax
                ? `Termasuk PPN (${parseFloat(getTax.percentage)}%)`
                : `PPN (${parseFloat(getTax.percentage)}%)`,
              amount: taxAmount,
              description: getTax.description,
              inclusiveTax: member.inclusiveTax,
              showInvoice: true,
            });
          }
        }

        // Final nominal before unique code
        const finalBaseNominal = totalAmountWithoutFee + arrearsAmount;

        // --- UNIQUE CODE GENERATION PER MEMBER ---
        let initialAdminFee = 0; // Admin fee 0 dulu sesuai request
        let initialUniqueCode = 0;

        if (getBilling?.isUniqueCode) {
          if (getBilling?.uniqueCodeMode === "fixed") {
            initialUniqueCode = member.uniqueCodes || 0;
          } else {
            let isUnique = false;
            let attempts = 0;
            const maxAttempts = 50;
            while (!isUnique && attempts < maxAttempts) {
              const uniqueCodeVal = Math.floor(Math.random() * 899) + 100;

              const collision = await HistoryPayment.findOne({
                where: {
                  status: "PENDING",
                  [db.literal("1")]: db.literal(
                    `1 AND totalAmount + adminFee + uniqueCode = ${finalBaseNominal + initialAdminFee + uniqueCodeVal}`,
                  ),
                },
                include: [
                  {
                    model: Member,
                    where: { vendorId: member.vendorId },
                    required: true,
                  },
                ],
              });

              if (!collision) {
                initialUniqueCode = uniqueCodeVal;
                isUnique = true;
              }
              attempts++;
            }
          }
        }

        let body = {
          invoiceId: await generateInvoiceIDCustomer(),
          title: `Tagihan Bulan ${DateTime.fromISO(monthYear).setLocale("id").toFormat("LLLL yyyy")}`,
          paymentType: "payment_subscription",
          description: `Tagihan Internet ${member.user.name}`,
          name: member.user.name,
          amount: basePrice + arrearsAmount,
          totalAmount: finalBaseNominal,
          memberId: member.id,
          vendorId: Number(member.vendorId),
          adminFee: initialAdminFee,
          uniqueCode: initialUniqueCode,
          monthYear: monthsYears,
          status: "PENDING",
          referencePayment: referencePayment,
        };

        const create = await HistoryPayment.create(body);

        if (historyDetail.length > 0) {
          let bodyDetail = historyDetail.map((item) => {
            return { ...item, ...{ historyPaymentId: create.id } };
          });
          await HistoryPaymentDetail.bulkCreate(bodyDetail);
        }
      }
    } else {
      const getHistory = await HistoryPayment.findOne({
        where: {
          memberId: memberId,
          monthYear: monthsYears,
        },
      });

      if (getHistory) {
        return res.json({
          success: false,
          message: "Invoice tersebut sudah ada",
        });
      }
      let referenceInvoiceIds = [];
      let totalArrears = 0;

      // 1. Logic cancelAll (all unpaid months)
      if (cancelAll && monthYearBefore) {
        const lastSuccess = await HistoryPayment.findOne({
          where: { memberId, status: "SUCCESS" },
          order: [["monthYear", "DESC"]],
          attributes: ["monthYear"],
        });

        const monthYearFilter = lastSuccess
          ? { [Op.gt]: lastSuccess.monthYear, [Op.lt]: monthsYears }
          : { [Op.lt]: monthsYears };

        const unpaidInvoices = await HistoryPayment.findAll({
          where: {
            memberId: memberId,
            monthYear: monthYearFilter,
            status: { [Op.notIn]: ["SUCCESS"] },
          },
          order: [["monthYear", "DESC"]],
        });

        for (const inv of unpaidInvoices) {
          referenceInvoiceIds.push(inv.id);
          totalArrears += parseFloat(getMember.price);
        }

        if (unpaidInvoices.length > 0) {
          await HistoryPayment.update(
            { status: "CANCEL" },
            {
              where: {
                memberId: memberId,
                monthYear: monthYearFilter,
                status: { [Op.notIn]: ["SUCCESS", "CANCEL"] },
              },
            },
          );
        }
      }

      // 2. Logic custom previousInvoices (Multiple months)
      if (
        previousInvoices &&
        Array.isArray(previousInvoices) &&
        previousInvoices.length > 0
      ) {
        const invoices = await HistoryPayment.findAll({
          where: {
            id: { [Op.in]: previousInvoices },
            memberId: memberId,
            status: { [Op.notIn]: ["SUCCESS", "CANCEL"] },
          },
        });

        console.log(
          "FOUND Invoices:",
          invoices.map((i) => i.id),
        );
        for (const inv of invoices) {
          if (!referenceInvoiceIds.includes(inv.id)) {
            referenceInvoiceIds.push(inv.id);
            totalArrears += parseFloat(inv.amount);
            await HistoryPayment.update(
              { status: "CANCEL" },
              { where: { id: inv.id } },
            );
          }
        }
      }

      // --- CALCULATE BASE TOTAL (Amount + Arrears - Discount + Tax) ---
      let basePrice = parseFloat(amount);
      let discountAmount = 0;
      let taxAmount = 0;
      let historyDetail = [];
      let discountUsed = null;

      // 1. Discount
      if (!skipDiscount) {
        if (getMember.discountMasterId && getMember.discount_master) {
          discountUsed = getMember.discount_master;
        } else if (discountMasterId) {
          discountUsed = await DiscountMasters.findByPk(discountMasterId);
        }

        if (discountUsed && discountUsed.isActive) {
          const discountStartDate =
            getMember.discountMasterId === discountUsed.id
              ? DateTime.fromISO(getMember.discountStartDate || "1970-01-01")
              : DateTime.fromISO(monthsYears + "-01");
          const invoiceDate = DateTime.fromISO(monthsYears + "-01");

          let isValid = true;
          if (invoiceDate < discountStartDate.startOf("month")) isValid = false;
          if (isValid) {
            if (
              discountUsed.endDate &&
              invoiceDate >
                DateTime.fromISO(discountUsed.endDate).endOf("month")
            )
              isValid = false;
            if (
              discountUsed.durationMonths &&
              invoiceDate.diff(discountStartDate, "months").months >=
                discountUsed.durationMonths
            )
              isValid = false;
          }

          if (isValid) {
            discountAmount =
              discountUsed.discountType === "percentage"
                ? basePrice * (parseFloat(discountUsed.discountValue) / 100)
                : parseFloat(discountUsed.discountValue);
            if (discountAmount > basePrice) discountAmount = basePrice;
            historyDetail.push({
              title: `Diskon: ${discountUsed.name}`,
              amount: -discountAmount,
              description: discountUsed.description,
              inclusiveTax: false,
              showInvoice: true,
            });
          } else {
            discountUsed = null;
          }
        }
      }

      let priceAfterDiscount = basePrice - discountAmount;
      if (priceAfterDiscount < 0) priceAfterDiscount = 0;
      let totalAmountWithoutFee = priceAfterDiscount;

      // 2. Tax
      if (getMember.taxable) {
        const getTax = await TaxMasters.findByPk(Number(getMember.taxMasterId));
        if (getTax) {
          const taxRate = getTax.percentage / 100;
          if (getMember.inclusiveTax) {
            taxAmount = +(
              priceAfterDiscount -
              priceAfterDiscount / (1 + taxRate)
            ).toFixed(2);
          } else {
            taxAmount = +(priceAfterDiscount * taxRate).toFixed(2);
            totalAmountWithoutFee += taxAmount;
          }
          historyDetail.push({
            title: getMember.inclusiveTax
              ? `Termasuk PPN (${parseFloat(getTax.percentage)}%)`
              : `PPN (${parseFloat(getTax.percentage)}%)`,
            amount: taxAmount,
            description: getTax.description,
            inclusiveTax: getMember.inclusiveTax,
            showInvoice: true,
          });
        }
      }

      const finalBaseNominal = totalAmountWithoutFee + totalArrears;

      // --- UNIQUE CODE GENERATION ---
      let initialAdminFee = 0; // Admin fee 0 dulu sesuai request
      let initialUniqueCode = 0;

      if (getBilling?.isUniqueCode) {
        if (getBilling?.uniqueCodeMode === "fixed") {
          initialUniqueCode = getMember.uniqueCodes || 0;
        } else {
          let isUnique = false;
          let attempts = 0;
          const maxAttempts = 50;
          while (!isUnique && attempts < maxAttempts) {
            const uniqueCodeVal = Math.floor(Math.random() * 899) + 100;

            const collision = await HistoryPayment.findOne({
              where: {
                status: "PENDING",
                [db.literal("1")]: db.literal(
                  `1 AND totalAmount + adminFee + uniqueCode = ${finalBaseNominal + initialAdminFee + uniqueCodeVal}`,
                ),
              },
              include: [
                {
                  model: Member,
                  where: { vendorId: getMember.vendorId },
                  required: true,
                },
              ],
            });

            if (!collision) {
              initialUniqueCode = uniqueCodeVal;
              isUnique = true;
            }
            attempts++;
          }
        }
      }

      const invoiceId = await generateInvoiceIDCustomer();
      const create = await HistoryPayment.create({
        invoiceId,
        title: `Tagihan Bulan ${DateTime.fromISO(monthYear).toFormat("LL-yyyy")}`,
        paymentType: "payment_subscription",
        description: `Tagihan Internet ${name}`,
        name,
        amount: basePrice + totalArrears,
        totalAmount: finalBaseNominal,
        memberId,
        adminFee: initialAdminFee,
        uniqueCode: initialUniqueCode,
        vendorId: Number(getMember.vendorId),
        monthYear: DateTime.fromISO(monthYear).toFormat("yyyy-MM"),
        status: "PENDING",
        skipDiscount,
        discountMasterId: discountUsed?.id ?? null,
        referencePayment:
          referenceInvoiceIds.length > 0 ? referenceInvoiceIds.join(",") : null,
      });

      if (historyDetail.length > 0) {
        let bodyDetail = historyDetail.map((item) => {
          return { ...item, ...{ historyPaymentId: create.id } };
        });
        await HistoryPaymentDetail.bulkCreate(bodyDetail);
      }
    }

    return res.json({
      success: true,
      message: "Invoice berhasil di buat",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: error["name"] ?? "",
        error: validateData,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

/**
 * updateInvoiceLast
 * Dipanggil ketika invoice yang di-cancel (misal Januari) di-edit menjadi SUCCESS.
 * Jika ada invoice berikutnya (misal Februari) yang me-reference invoice ini
 * dan masih PENDING, maka amount Februari dikembalikan ke harga aslinya
 * (dikurangi porsi Januari) dan dihitung ulang diskon + pajak.
 *
 * @param {number} id - ID invoice yang sedang di-edit (misal Januari)
 */
const updateInvoiceLast = async (id) => {
  // 1. Cari invoice yang me-reference invoice ini (menggunakan Op.or dengan like untuk handle multi-ID)
  const getRelationInvoice = await HistoryPayment.findOne({
    where: {
      [Op.or]: [
        { referencePayment: String(id) },
        { referencePayment: { [Op.like]: `${id},%` } },
        { referencePayment: { [Op.like]: `%,${id}` } },
        { referencePayment: { [Op.like]: `%,${id},%` } },
      ],
    },
  });

  // Jika tidak ada invoice yang me-reference, tidak perlu aksi
  if (!getRelationInvoice) return;

  // Hanya proses jika invoice referensi masih PENDING
  if (getRelationInvoice.status !== "PENDING") return;

  // 2. Ambil data invoice yang sedang di-edit (Januari) untuk tahu amount aslinya
  const getOriginalInvoice = await HistoryPayment.findByPk(id);
  if (!getOriginalInvoice) return;

  // 3. Hitung amount baru untuk invoice Februari (kurangi porsi Januari)
  const newAmount =
    parseFloat(getRelationInvoice.amount) -
    parseFloat(getOriginalInvoice.amount);

  // Pastikan amount tidak negatif
  const finalNewAmount = newAmount > 0 ? newAmount : 0;
  if (finalNewAmount == 0) return;

  // 4. Ambil data member untuk recalculate diskon & pajak
  const getMember = await Member.findByPk(getRelationInvoice.memberId, {
    include: [{ model: TaxMasters }, { model: DiscountMasters }],
  });

  let basePrice = finalNewAmount;
  let totalAmount = basePrice;
  let discountAmount = 0;
  let historyDetail = [];
  const monthsYears = getRelationInvoice.monthYear; // yyyy-MM

  // 5. Recalculate DISCOUNT untuk invoice Februari
  let discount = null;
  let discountStartDate = null;

  if (!getRelationInvoice.skipDiscount && getMember) {
    if (getMember.discountMasterId && getMember.discount_master) {
      discount = getMember.discount_master;
      discountStartDate = DateTime.fromISO(
        getMember.discountStartDate || "1970-01-01",
      );
    } else if (getRelationInvoice.discountMasterId) {
      discount = await DiscountMasters.findByPk(
        getRelationInvoice.discountMasterId,
      );
      discountStartDate = DateTime.fromISO(monthsYears + "-01");
    }
  }

  if (discount) {
    const invoiceDate = DateTime.fromISO(monthsYears + "-01");
    let isValid = true;

    if (invoiceDate < discountStartDate.startOf("month")) isValid = false;

    if (isValid) {
      if (discount.endDate) {
        const discountEndDate = DateTime.fromISO(discount.endDate);
        if (invoiceDate > discountEndDate.endOf("month")) isValid = false;
      }
      if (discount.durationMonths) {
        const diff = invoiceDate.diff(discountStartDate, "months").months;
        if (diff >= discount.durationMonths) isValid = false;
      }
    }

    if (isValid && discount.isActive) {
      let val = 0;
      if (discount.discountType === "percentage") {
        val = basePrice * (parseFloat(discount.discountValue) / 100);
      } else {
        val = parseFloat(discount.discountValue);
      }
      if (val > basePrice) val = basePrice;

      discountAmount = val;

      historyDetail.push({
        title: `Diskon: ${discount.name}`,
        amount: -discountAmount,
        description: discount.description,
        inclusiveTax: false,
        showInvoice: true,
        historyPaymentId: getRelationInvoice.id,
      });
    }
  }

  let priceAfterDiscount = basePrice - discountAmount;
  if (priceAfterDiscount < 0) priceAfterDiscount = 0;
  totalAmount = priceAfterDiscount;

  // 6. Recalculate TAX / PPN untuk invoice Februari
  if (getMember && getMember.taxable) {
    const getTax = getMember.tax_master;
    if (getTax) {
      const harga = priceAfterDiscount;
      const taxRate = getTax.percentage / 100;
      let taxAmount = 0;

      if (getMember.inclusiveTax) {
        const dpp = +(harga / (1 + taxRate)).toFixed(2);
        taxAmount = +(harga - dpp).toFixed(2);
        totalAmount = priceAfterDiscount;
      } else {
        taxAmount = +(harga * taxRate).toFixed(2);
        totalAmount = +(priceAfterDiscount + taxAmount).toFixed(2);
      }

      historyDetail.push({
        title: getMember.inclusiveTax
          ? `Termasuk PPN (${parseFloat(getTax.percentage)}%)`
          : `PPN (${parseFloat(getTax.percentage)}%)`,
        amount: taxAmount,
        description: getTax.description,
        inclusiveTax: getMember.inclusiveTax,
        showInvoice: true,
        historyPaymentId: getRelationInvoice.id,
      });

      if (getTax.isBhpUso) {
        const taxBhp = harga * (getTax.bhpPercentage / 100);
        historyDetail.push({
          title: "Utang BHP",
          amount: taxBhp,
          description: getTax.description,
          inclusiveTax: false,
          showInvoice: getTax.showBhpUso,
          historyPaymentId: getRelationInvoice.id,
        });

        const taxUso = harga * (getTax.usoPercentage / 100);
        historyDetail.push({
          title: "Utang USO",
          amount: taxUso,
          description: getTax.description,
          inclusiveTax: false,
          showInvoice: getTax.showBhpUso,
          historyPaymentId: getRelationInvoice.id,
        });
      }
    }
  }

  // 7. Update invoice Februari di database
  await HistoryPayment.update(
    {
      amount: finalNewAmount,
      totalAmount: totalAmount,
      referencePayment: null, // Hapus relasi karena Januari sudah SUCCESS
      discountMasterId: discount?.id ?? null,
    },
    {
      where: {
        id: getRelationInvoice.id,
      },
    },
  );

  // 8. Hapus detail lama & buat ulang
  await HistoryPaymentDetail.destroy({
    where: { historyPaymentId: getRelationInvoice.id },
  });

  if (historyDetail.length > 0) {
    await HistoryPaymentDetail.bulkCreate(historyDetail);
  }
};

export const updateInvoice = async (req, res) => {
  let validateData = [];
  const paymentId = req.params.id;
  const {
    amount = 0,
    memberId = null,
    status = "PENDING",
    monthYear = null,
    uniqueCode = undefined,
    skipDiscount = false,
    discountMasterId = null, // Custom discount untuk invoice ini
    previousInvoices = [], // List ID invoice sebelumnya yang akan digabung
    approveDate = null,
  } = req.body;
  try {
    if (amount < 10000) {
      validateData.push({
        message: "Jumlah minimal 10000",
        path: "amount",
      });
    }
    await HistoryPayment.build({ monthYear, amount }).validate();

    if (!monthYear) {
      validateData.push({
        message: "Tanggal wajib di isi",
        path: "monthYear",
      });
    }

    let monthsYears = DateTime.fromISO(monthYear).toFormat("yyyy-MM");
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    const getLastPayment = await HistoryPayment.findByPk(paymentId);

    // return res.json(getRelationInvoice)
    if (!getLastPayment) {
      return res.status(404).json({
        success: false,
        message: "Invoice tidak ditemukan",
      });
    }

    const finalAmount = req.body.hasOwnProperty("amount")
      ? amount
      : getLastPayment.amount;

    // 1. Konsolidasi Reference Payment (Sinkronisasi status CANCEL)
    const existingRefs = getLastPayment.referencePayment
      ? String(getLastPayment.referencePayment)
          .split(",")
          .map((id) => id.trim())
          .filter((id) => id)
      : [];

    // Validasi list previousInvoices yang baru dari request
    let validatedNewRefs = [];
    if (previousInvoices && Array.isArray(previousInvoices)) {
      const invoices = await HistoryPayment.findAll({
        where: {
          id: { [Op.in]: previousInvoices },
          memberId: getLastPayment.memberId,
          status: { [Op.notIn]: ["SUCCESS"] },
        },
        attributes: ["id"],
      });
      validatedNewRefs = invoices.map((inv) => String(inv.id));
    }

    // Identifikasi reference yang dihapus (ada di DB tapi tidak ada di request)
    const removedRefs = existingRefs.filter(
      (id) => !validatedNewRefs.includes(id),
    );
    if (removedRefs.length > 0) {
      await HistoryPayment.update(
        { status: "PENDING" },
        {
          where: { id: { [Op.in]: removedRefs } },
        },
      );
    }

    // Identifikasi reference yang baru ditambahkan (ada di request tapi belum ada di DB)
    const addedRefs = validatedNewRefs.filter(
      (id) => !existingRefs.includes(id),
    );
    if (addedRefs.length > 0) {
      await HistoryPayment.update(
        { status: "CANCEL" },
        {
          where: { id: { [Op.in]: addedRefs } },
        },
      );
    }

    const newRefs = validatedNewRefs;
    const finalReferencePayment = newRefs.length > 0 ? newRefs.join(",") : null;

    // 2. Hitung total tunggakan dari semua reference tersebut
    let totalArrears = 0;
    if (finalReferencePayment) {
      const allRefs = await HistoryPayment.findAll({
        where: { id: { [Op.in]: newRefs } },
        attributes: ["amount"],
        raw: true,
      });
      allRefs.forEach((r) => {
        totalArrears += parseFloat(r.amount || 0);
      });
    }

    if (getLastPayment.monthYear !== monthsYears) {
      const getHistory = await HistoryPayment.findOne({
        where: {
          memberId: getLastPayment.memberId,
          monthYear: monthsYears,
        },
      });

      if (getHistory) {
        return res.json({
          success: false,
          message: "Invoice tersebut sudah ada",
        });
      }
    }

    let getUser = null;
    if (req["userChildId"]) {
      getUser = await Users.findByPk(req.userChildId);
    }

    const getMember = await Member.findByPk(getLastPayment.memberId, {
      include: [{ model: TaxMasters }, { model: DiscountMasters }],
    });

    // Gunakan basePrice:
    // - Jika ada di req.body: anggap itu harga baru (Raw) yang dikirim frontend
    // - Jika tidak ada: ambil dari DB dan kurangi tunggakan agar dapat harga bersihnya.
    let basePrice = req.body.hasOwnProperty("amount")
      ? parseFloat(amount)
      : parseFloat(finalAmount) - totalArrears;

    if (basePrice < 0) basePrice = 0;

    let totalAmount = basePrice + totalArrears;
    let historyDetail = [];
    let discountAmount = 0;

    // --- DISCOUNT LOGIC (Update Invoice) ---
    // Prioritas: 1) Member punya discount, 2) Custom discountMasterId dari frontend
    // Skip discount if skipDiscount is true
    let discount = null;
    let discountStartDate = null;

    if (!skipDiscount) {
      if (
        getMember &&
        getMember.discountMasterId &&
        getMember.discount_master
      ) {
        // Pelanggan sudah punya diskon dari master
        discount = getMember.discount_master;
        discountStartDate = DateTime.fromISO(
          getMember.discountStartDate || "1970-01-01",
        );
      } else if (discountMasterId) {
        // Gunakan custom discount dari frontend
        discount = await DiscountMasters.findByPk(discountMasterId);
        // Untuk custom discount, gunakan tanggal invoice sebagai start date
        discountStartDate = DateTime.fromISO(monthsYears + "-01");
      }
    }

    if (discount) {
      const invoiceDate = DateTime.fromISO(monthsYears + "-01");

      let isValid = true;

      if (invoiceDate < discountStartDate.startOf("month")) isValid = false;

      if (isValid) {
        if (discount.endDate) {
          const discountEndDate = DateTime.fromISO(discount.endDate);
          if (invoiceDate > discountEndDate.endOf("month")) isValid = false;
        }
        if (discount.durationMonths) {
          const diff = invoiceDate.diff(discountStartDate, "months").months;
          if (diff >= discount.durationMonths) isValid = false;
        }
      }

      if (isValid && discount.isActive) {
        let val = 0;
        if (discount.discountType === "percentage") {
          val = basePrice * (parseFloat(discount.discountValue) / 100);
        } else {
          val = parseFloat(discount.discountValue);
        }
        if (val > basePrice) val = basePrice;

        discountAmount = val;

        historyDetail.push({
          title: `Diskon: ${discount.name}`,
          amount: -discountAmount,
          description: discount.description,
          inclusiveTax: false,
          showInvoice: true,
          historyPaymentId: paymentId,
        });
      }
    }

    let priceAfterDiscount = basePrice - discountAmount;
    if (priceAfterDiscount < 0) priceAfterDiscount = 0;
    totalAmount = priceAfterDiscount + totalArrears;

    if (getMember && getMember.taxable) {
      const getTax = getMember.tax_master;
      if (getTax) {
        const harga = priceAfterDiscount; // Use discounted price
        const taxRate = getTax.percentage / 100;
        let taxAmount = 0;

        if (getMember.inclusiveTax) {
          const dpp = +(harga / (1 + taxRate)).toFixed(2);
          taxAmount = +(harga - dpp).toFixed(2);
          totalAmount = priceAfterDiscount + totalArrears;
        } else {
          taxAmount = +(harga * taxRate).toFixed(2);
          totalAmount = +(
            priceAfterDiscount +
            taxAmount +
            totalArrears
          ).toFixed(2);
        }

        historyDetail.push({
          title: getMember.inclusiveTax
            ? `Termasuk PPN (${parseFloat(getTax.percentage)}%)`
            : `PPN (${parseFloat(getTax.percentage)}%)`,
          amount: taxAmount,
          description: getTax.description,
          inclusiveTax: getMember.inclusiveTax,
          showInvoice: true,
          historyPaymentId: paymentId,
        });

        if (getTax.isBhpUso) {
          const taxBhp = harga * (getTax.bhpPercentage / 100);
          historyDetail.push({
            title: "Utang BHP",
            amount: taxBhp,
            description: getTax.description,
            inclusiveTax: false,
            showInvoice: getTax.showBhpUso,
            historyPaymentId: paymentId,
          });

          const taxUso = harga * (getTax.usoPercentage / 100);
          historyDetail.push({
            title: "Utang USO",
            amount: taxUso,
            description: getTax.description,
            inclusiveTax: false,
            showInvoice: getTax.showBhpUso,
            historyPaymentId: paymentId,
          });
        }
      }
    }

    let dataUpdate = {
      amount: basePrice + totalArrears, // Simpan amount total (base + arrears)
      totalAmount: totalAmount,
      monthYear: monthsYears,
      status: status,
      approveBy: getUser ? getUser.name : "admin",
      skipDiscount: skipDiscount,
      discountMasterId: discount?.id ?? null,
      referencePayment: finalReferencePayment,
    };

    if (uniqueCode !== undefined) {
      dataUpdate["uniqueCode"] = uniqueCode;
    }

    if (status == "SUCCESS") {
      dataUpdate["adminFee"] = 0;
      dataUpdate["gatewayFee"] = 0;
      dataUpdate["uniqueCode"] = 0;
      if (approveDate) {
        dataUpdate["approveDate"] = DateTime.fromISO(approveDate).toJSDate();
      }

      const journalResult = await createJournalPaymentSubs(getLastPayment.id, "101");
      if (!journalResult.success) {
        return res.json({ success: false, message: `Gagal membuat jurnal: ${journalResult.message}` });
      }

      await updateInvoiceLast(getLastPayment.id);
    } else {
      dataUpdate["adminFee"] = 0;
      dataUpdate["gatewayFee"] = 0;

      await JournalVoucher.destroy({
        where: {
          referenceId: paymentId,
          referenceTable: "history_payment",
        },
      });

      await CollectorCollection.destroy({
        where: {
          historyPaymentId: paymentId,
          status: { [Op.lt]: 3 },
        },
      });
    }

    if (status == "PENDING") {
      dataUpdate["paymentUrl"] = null;
      dataUpdate["payload"] = null;
      dataUpdate["approveDate"] = null;
    }

    await HistoryPayment.update(dataUpdate, {
      where: {
        id: paymentId,
      },
    });

    // Sync updated amount to CollectorCollection (if exists and not yet verified)
    await CollectorCollection.update(
      { amount: dataUpdate.totalAmount },
      {
        where: {
          historyPaymentId: paymentId,
          status: { [Op.lt]: 3 }, // Only sync if not yet verified (status 1 or 2)
        },
      }
    );

    if (historyDetail.length > 0) {
      await HistoryPaymentDetail.destroy({
        where: { historyPaymentId: paymentId },
      });
      await HistoryPaymentDetail.bulkCreate(historyDetail);
    }

    if (req.userChildId) {
      await LogActivity.create({
        title: "Ubah Invoice",
        message: `<b>${getUser.name}</b> telah mengubah invoice dari <b>${getLastPayment.invoiceId}</b>`,
        logType: "update_invoice",
        method: "POST",
        payload: JSON.stringify({
          memberId: getLastPayment.memberId,
          name: getLastPayment.name,
          invoiceId: getLastPayment.invoiceId,
        }),
        action: "edit",
        icon: "bi bi-pencil-fill",
        severity: "success",
        userId: req.userId,
      });
    }

    return res.json({
      success: true,
      message: "Invoice berhasil di ubah",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: error["name"] ?? "",
        error: validateData,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const sendWhatsappCustomer = async (req, res) => {
  const {
    whatsappMouleId,
    formMessage,
    memberId,
    name,
    historyPaymentId,
    imageBase64,
    selectedTemplateId,
    billingTemplateName,
  } = req.body;
  let isResponse = false;
  try {
    // return res.json(req.body)
    const getMember = await Member.findByPk(memberId);
    const getWhatsappDevice = await WhatsappModule.findByPk(whatsappMouleId);
    const getSubs = await VendorSubscription.findOne({
      where: {
        userId: getWhatsappDevice.userId,
      },
      include: {
        model: Package,
      },
      raw: true,
      nest: true,
    });

    isResponse = true;
    res.json({
      success: true,
      message: "Pesan sedang di kirim",
    });

    let dataMessage = formMessage;
    if (getWhatsappDevice.status == 1) {
      if (getSubs?.["package"]) {
        if (getSubs?.["package"]?.["slug"] == "free") {
          const watermark = "\n\nSent via wiku.app";
          dataMessage = formMessage + watermark;
        }
      }
      let target = [
        {
          number: getMember.whatsappNo,
          message: dataMessage,
        },
      ];
      // Handle Apico/WABA Official template
      if (getWhatsappDevice.deviceType === "apico" || getWhatsappDevice.deviceType === "official" || (getWhatsappDevice.deviceType === "general" && getWhatsappDevice.isWaba)) {
        // Priority 1: billingTemplateName passed directly from billing config
        if (billingTemplateName) {
          target[0].templateName = billingTemplateName;
        }
        // Priority 2: look up MessageTemplate by selectedTemplateId
        else if (selectedTemplateId) {
          try {
            const { default: MessageTemplate } = await import("../../models/MessageTemplate.js");
            const company = await CompanyInformation.findOne({ where: { userId: getWhatsappDevice.userId } });
            const tpl = await MessageTemplate.findByPk(selectedTemplateId);
            if (tpl && tpl.platformType === "apico") {
              const code = (company?.vendorCode || "").toLowerCase().replace(/[^a-z0-9_]/g, "_");
              target[0].templateName = `msg_${code}_${tpl.id}`;
            }
          } catch (_) {}
        }
      }
      // Tambahkan image jika ada
      if (imageBase64) {
        target[0].image = imageBase64;
      }
      await WhatsappClient.sendMessage(target, getWhatsappDevice.token, undefined, getWhatsappDevice.id);
      await sendNotifUser([getMember.userId], dataMessage);
    } else {
      await LogActivity.create({
        title: "Kirim pesan gagal",
        message: `Sesi whatsapp kadaluwarsa`,
        logType: "send_broadcast",
        method: "GET",
        payload: JSON.stringify({
          memberId: getMember.id,
          name: getMember.name,
          message: dataMessage,
          whatsappNo: getMember.whatsappNo,
        }),
        action: "",
        icon: "error",
        severity: "danger",
        userId: getWhatsappDevice.userId,
      });
    }
  } catch (error) {
    if (!isResponse) {
      console.log(error);
      Sentry.captureException(
        error?.["response"] ? JSON.stringify(error.response.data) : error,
      );
      return res.json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const sendBillingMessage = async (req, res) => {
  try {
    let { historyPaymentId, invoiceId, messageType } = req.body;

    if (!messageType) {
      return res.json({ success: false, message: "Parameter tidak lengkap" });
    }

    const validTypes = ["tagihan", "jatuh_tempo", "isolir", "berhasil"];
    if (!validTypes.includes(messageType)) {
      return res.json({ success: false, message: "Tipe pesan tidak valid" });
    }

    // Accept either historyPaymentId (numeric) or invoiceId (string like INV-xxx)
    if (!historyPaymentId && !invoiceId) {
      return res.json({ success: false, message: "historyPaymentId atau invoiceId wajib diisi" });
    }

    const fieldMap = {
      tagihan: "messageWhatsapp",
      jatuh_tempo: "messageWhatsappDueDate",
      isolir: "messageWhatsappIsolir",
      berhasil: "messageWhatsappSuccess",
    };
    const tplFieldMap = {
      tagihan: "tplBilling",
      jatuh_tempo: "tplDueDate",
      isolir: "tplIsolir",
      berhasil: "tplSuccess",
    };
    const labelMap = {
      tagihan: "Tagihan",
      jatuh_tempo: "Jatuh Tempo",
      isolir: "Isolir",
      berhasil: "Pembayaran Berhasil",
    };

    let getInvoice;
    if (historyPaymentId) {
      getInvoice = await HistoryPayment.findByPk(historyPaymentId, {
        include: [{ model: HistoryPaymentDetail }],
      });
    } else {
      getInvoice = await HistoryPayment.findOne({
        where: { invoiceId },
        include: [{ model: HistoryPaymentDetail }],
      });
    }
    if (!getInvoice) {
      return res.json({ success: false, message: "Invoice tidak ditemukan" });
    }

    const getMember = await Member.findByPk(getInvoice.memberId, {
      include: [
        { model: Users },
        { model: VendorRegion, as: "vendorRegion" },
        { model: VendorOdp, as: "vendor_odp" },
        { model: VendorPackage, as: "vendor_package" },
      ],
    });
    if (!getMember) {
      return res.json({ success: false, message: "Pelanggan tidak ditemukan" });
    }

    const getCompany = await CompanyInformation.findOne({ where: { userId: req.userId } });
    const billingConfig = await VendorBilling.findOne({ where: { userId: req.userId } });
    if (!billingConfig) {
      return res.json({ success: false, message: "Konfigurasi billing tidak ditemukan" });
    }

    let templateMessage = billingConfig[fieldMap[messageType]];
    if (!templateMessage) {
      return res.json({
        success: false,
        message: `Template pesan ${labelMap[messageType]} belum diatur, silahkan atur di pengaturan billing`,
      });
    }

    if (!billingConfig.whatsappModuleId) {
      return res.json({ success: false, message: "Device WhatsApp belum dikonfigurasi di pengaturan billing" });
    }

    const getDevice = await WhatsappModule.findByPk(billingConfig.whatsappModuleId);
    if (!getDevice) {
      return res.json({ success: false, message: "Device WhatsApp tidak ditemukan" });
    }

    if (!getMember.whatsappNo || getMember.whatsappNo === "null") {
      return res.json({ success: false, message: "Nomor WhatsApp pelanggan tidak ditemukan" });
    }

    const messageWa = formatMessage(templateMessage, getMember, getInvoice, getCompany);

    let sendResult;
    if (getDevice.deviceType === "apico" || (getDevice.deviceType === "general" && getDevice.isWaba)) {
      const tplName = billingConfig[tplFieldMap[messageType]];
      const totalAmount = parseFloat(getInvoice.totalAmount || 0) +
        parseFloat(getInvoice.adminFee || 0) +
        parseFloat(getInvoice.uniqueCode || 0);
      const amount = parseFloat(getInvoice.amount || getMember.price || 0);
      const formatCurrency = (val) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(val);
      let jatuhTempo = "-", tanggalTagihan = "-";
      try {
        const billingDay = Number(getMember.billingDate) || 1;
        const dueDateInterval = Number(getMember.dueDateInterval) || 5;
        const monthYear = getInvoice.monthYear ? DateTime.fromISO(getInvoice.monthYear) : DateTime.now();
        const safeDay = Math.min(billingDay, monthYear.daysInMonth);
        const billingDateObj = monthYear.set({ day: safeDay });
        const dueDate = billingDateObj.plus({ days: dueDateInterval });
        jatuhTempo = dueDate.setLocale("id").toFormat("dd MMMM yyyy");
        tanggalTagihan = billingDateObj.setLocale("id").toFormat("dd MMMM yyyy");
      } catch (_) {}
      const replacements = {
        nama_pelanggan: getMember.user?.name || getMember.name || "-",
        id_pelanggan: getMember.customerCode || "-",
        wilayah: getMember.vendorRegion?.name || getMember.vendor_region?.name || "-",
        odp: getMember.vendor_odp?.name || "-",
        paket: getMember.vendor_package?.name || "-",
        harga_paket: formatCurrency(getMember.price || amount),
        jumlah_tagihan: formatCurrency(amount),
        total: formatCurrency(totalAmount),
        ppn: "-",
        invoice_id: getInvoice.invoiceId,
        company_name: getCompany?.name || "-",
        company_email: getCompany?.email || "-",
        company_whatsapp: getCompany?.whatsappNo || "-",
        payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${getInvoice.invoiceId}`,
        contact: getCompany?.email || "-",
        username: getMember.username || "-",
        password: getMember.password || "-",
        jatuh_tempo: jatuhTempo,
        jatuhtempo: jatuhTempo,
        jatuhTempo: jatuhTempo,
        tanggal_tagihan: tanggalTagihan,
        expired_date: jatuhTempo,
        status_pembayaran: getInvoice.status === "SUCCESS" ? "Berhasil" : "Pending",
      };

      // For Apico: send via template with parameter count from registered template
      let paramCount = 0;
      try {
        const tplResp = await axios.get("https://chat.api.co.id/api/v1/public/templates", {
          headers: { Authorization: `Bearer ${getDevice.token}` },
          timeout: 10000,
        });
        const apicoTpl = (tplResp.data?.data || []).find(t => t.template_name === tplName);
        if (apicoTpl?.content) {
          const ms = apicoTpl.content.match(/\{\{(\d+)\}\}/g) || [];
          paramCount = ms.reduce((mx, m) => Math.max(mx, parseInt(m.replace(/\D/g,""), 10) || 0), 0);
        }
      } catch (_) {}

      // Build parameters matching the count Apico expects, using available replacements
      const currentVars = ApicoTemplateService.parseVariables(templateMessage);
      const safe = (s) => String(s ?? "-").replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024);
      const count = paramCount || currentVars.length;
      const parameters = [];
      for (let i = 0; i < count; i++) {
        const key = currentVars[i];
        const val = key ? (replacements[key] || replacements[key.replace(/\s+/g, '_')] || "-") : "-";
        parameters.push({ type: "text", text: safe(val) });
      }

      sendResult = await WhatsappClient.sendMessage(
        [{ number: getMember.whatsappNo, message: messageWa, parameters, templateName: tplName }],
        getDevice.token, undefined, getDevice.id,
      );
    } else {
      sendResult = await WhatsappClient.sendMessage(
        [{ number: getMember.whatsappNo, message: messageWa }],
        getDevice.token, undefined, getDevice.id,
      );
    }

    await LogActivity.create({
      title: `Kirim WA ${labelMap[messageType]} ke ${getMember.user?.name || getMember.name}`,
      message: `Pesan ${labelMap[messageType]} telah dikirim ke ${getMember.whatsappNo}`,
      logType: "send_message",
      method: "POST",
      payload: JSON.stringify({
        memberId: getMember.id,
        invoiceId: getInvoice.invoiceId,
        messageType,
        deviceType: getDevice.deviceType,
      }),
      action: `wa_${messageType}_manual_sent`,
      icon: "pi pi-whatsapp",
      severity: "info",
      userId: req.userId,
    });

    return res.json({
      success: sendResult?.success !== false,
      message: sendResult?.success !== false ? "Pesan berhasil dikirim" : sendResult?.message || "Gagal mengirim pesan",
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.json({ success: false, message: error.message || "Terjadi kesalahan" });
  }
};

export const deleteInvoice = async (req, res) => {
  try {
    const getInvoice = await HistoryPayment.findOne({
      where: {
        id: req.params.id,
      },
    });

    if (req.userChildId) {
      const getUser = await Users.findOne({
        where: {
          id: req.userChildId,
        },
      });
      await LogActivity.create({
        title: "Hapus Invoice",
        message: `<b>${getUser.name}</b> telah menghapus invoice dari <b>${getInvoice.invoiceId}</b>`,
        logType: "delete_invoice",
        method: "DELETE",
        payload: JSON.stringify({
          memberId: getInvoice.memberId,
          name: getInvoice.name,
          invoiceId: getInvoice.invoiceId,
        }),
        action: "delete",
        icon: "bi bi-trash-fill",
        severity: "danger",
        userId: req.userId,
      });
    }

    await HistoryPayment.destroy({
      where: {
        id: req.params.id,
      },
    });

    await JournalVoucher.destroy({
      where: {
        referenceTable: "history_payment",
        referenceId: req.params.id,
      },
    });

    return res.json({
      success: true,
      message: "Invoice berhasil di hapus",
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

function formatMessage(template, member, historyPayment, companyInfo, includeUniqueCode = true) {
  if (!template) return "";
  const totalAmount = includeUniqueCode
    ? parseFloat(historyPayment.totalAmount || 0)
    : (parseFloat(historyPayment.totalAmount || 0) - parseFloat(historyPayment.uniqueCode || 0));

  // Calculate due date from billing date + interval
  let jatuhTempo = "-";
  try {
    const billingDay = Number(member.billingDate) || 1;
    const dueDateInterval = Number(member.dueDateInterval) || 5;
    const monthYear = historyPayment.monthYear
      ? DateTime.fromISO(historyPayment.monthYear)
      : DateTime.now();
    const safeDay = Math.min(billingDay, monthYear.daysInMonth);
    const billingDateObj = monthYear.set({ day: safeDay });
    const dueDate = billingDateObj.plus({ days: dueDateInterval });
    jatuhTempo = dueDate.setLocale("id").toFormat("dd MMMM yyyy");
  } catch (_) {}

  // Estimate tax
  let ppnAmount = 0;
  if (member.taxable && member.tax_master) {
    try {
      const taxRate = member.tax_master.percentage / 100;
      const amount = parseFloat(historyPayment.amount || member.price || 0);
      if (member.inclusiveTax) {
        const dpp = +(amount / (1 + taxRate)).toFixed(2);
        ppnAmount = +(amount - dpp).toFixed(2);
      } else {
        ppnAmount = +(amount * taxRate).toFixed(2);
      }
    } catch (_) {}
  }

  const formatCurrency = (val) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(val);
  const amount = parseFloat(historyPayment.amount || member.price || 0);

  // Build tanggal_tagihan from billing date
  let tanggalTagihan = "-";
  try {
    const monthYear = historyPayment.monthYear
      ? DateTime.fromISO(historyPayment.monthYear)
      : DateTime.now();
    const billingDay = Number(member.billingDate) || 1;
    const safeDay = Math.min(billingDay, monthYear.daysInMonth);
    const tgl = monthYear.set({ day: safeDay });
    tanggalTagihan = tgl.setLocale("id").toFormat("dd MMMM yyyy");
  } catch (_) {}

  const repl = {
    nama_pelanggan: member.user?.name || member.name || "-",
    id_pelanggan: member.customerCode || "-",
    wilayah: member.vendorRegion?.name || member.vendor_region?.name || "-",
    odp: member.vendor_odp?.name || "-",
    paket: member.vendor_package?.name || "-",
    harga_paket: formatCurrency(member.price || amount),
    jumlah_tagihan: formatCurrency(amount),
    total: formatCurrency(totalAmount),
    ppn: formatCurrency(ppnAmount),
    invoice_id: historyPayment.invoiceId,
    company_name: companyInfo?.name || "-",
    company_email: companyInfo?.email || "-",
    company_whatsapp: companyInfo?.whatsappNo || "-",
    payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${historyPayment.invoiceId}`,
    contact: companyInfo?.email || "-",
    username: member.username || "-",
    password: member.password || "-",
    jatuh_tempo: jatuhTempo,
    jatuhtempo: jatuhTempo,
    jatuhTempo: jatuhTempo,
    tanggal_tagihan: tanggalTagihan,
    expired_date: jatuhTempo,
    status_pembayaran: historyPayment.status === "SUCCESS" ? "Berhasil" : historyPayment.status === "PENDING" ? "Pending" : historyPayment.status === "CANCEL" ? "Dibatalkan" : historyPayment.status === "FAILED" ? "Gagal" : historyPayment.status || "-",
  };
  return template.replace(/\[([^\]]+)\]/g, (m, k) => repl[k.trim().toLowerCase()] || m);
}

export const approvePayment = async (req, res) => {
  try {
    const paymentId = req.params.id;
    const {
      chartOfAccountId,
      description,
      sendMessage = false,
      message,
      whatsappDeviceId = null,
      includeUniqueCode = true,
    } = req.body;

    if (!chartOfAccountId) {
      return res.json({
        success: false,
        message: "Akun perkiraan wajib di isi",
      });
    }

    const getHistoryPayment = await HistoryPayment.findOne({
      where: {
        id: paymentId,
      },
      include: [
        {
          model: HistoryPaymentDetail,
        },
      ],
    });

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    getHistoryPayment.dataValues["description"] = description;

    if (getHistoryPayment) {
      const getMember = await Member.findOne({
        where: {
          id: getHistoryPayment.memberId,
        },
        include: [
          {
            model: Vendor,
          },
          {
            model: Users,
          },
          { model: VendorRegion, as: "vendorRegion" },
          { model: VendorOdp, as: "vendor_odp" },
          { model: VendorPackage, as: "vendor_package" },
        ],
      });

      const messageMember = {
        icon: "success",
        title: `Pembayaran Diterima`,
        message: `Pembayaran ${getHistoryPayment.invoiceId} Berhasil di terima.`,
        type: "notif",
        isStore: false,
        store: [],
      };

      sendNotifUser([getMember.userId], messageMember);
      sendNotification({
        title: `Pembayaran ${getHistoryPayment.invoiceId} Sukses`,
        description: `Terimakasi ${getMember.user.name} telah melakukan pembayaran, silahkan lakukan pengecekan di menu riwayat transaksi atau klik notifikasi ini.`,
        slug: "payment_subscription",
        payload: JSON.stringify(getHistoryPayment),
        route: "/member_payment?mobile=t&code=" + getHistoryPayment.invoiceId,
        userId: getMember.userId,
      });

      let dataUpdateMember = {
        isolir: false,
      };

      if (getMember.billingType === "rolling") {
        dataUpdateMember["billingDate"] = DateTime.now()
          .setZone("Asia/Jakarta")
          .toFormat("dd");
      }

      await Member.update(dataUpdateMember, {
        where: {
          id: getMember.id,
        },
      });

      const vendorBilling = await VendorBilling.findOne({
        where: { userId: req.userId },
        raw: true,
      });

      console.log(`[APPROVE WA] sendMessage=${sendMessage}, member=${getMember?.id}, whatsappNo=${getMember?.whatsappNo}`);

      if (
        (sendMessage || vendorBilling?.isWhatsappSuccess) &&
        getMember &&
        getMember?.["whatsappNo"]
      ) {
        const whatsappId = whatsappDeviceId || vendorBilling?.whatsappModuleId;
        console.log(`[APPROVE WA] whatsaapId=${whatsappId}`);
        if (whatsappId) {
          const getDevice = await WhatsappModule.findByPk(whatsappId);
          if (getDevice) {
            const deviceType = getDevice.deviceType;
            console.log(`[APPROVE WA] deviceType=${deviceType}, deviceId=${getDevice.id}, token=${getDevice.token?.substring(0, 20)}...`);

            let rawMessage = message;
            let messageWa;

            // Prioritas: (1) custom message dari user, (2) billing template (pakai messageWhatsappSuccess), (3) fallback
            if (rawMessage) {
              messageWa = formatMessage(rawMessage, getMember, getHistoryPayment, getCompany, includeUniqueCode);
            } else if (vendorBilling?.messageWhatsappSuccess) {
              console.log(`[APPROVE WA] Using billing template: messageWhatsappSuccess exists, length=${vendorBilling.messageWhatsappSuccess.length}`);
              messageWa = formatMessage(
                vendorBilling.messageWhatsappSuccess,
                getMember,
                getHistoryPayment,
                getCompany,
                includeUniqueCode,
              );
            } else {
              console.log(`[APPROVE WA] No message provided and no billing template, using fallback`);
              messageWa = `Terima kasih pembayaran telah di terima dengan invoice ${getHistoryPayment.invoiceId}.`;
            }

            // Untuk Apico: kirim nama template + daftar parameter (variable)
            if (deviceType === "apico" || (deviceType === "general" && getDevice.isWaba)) {
              const tplName = vendorBilling?.tplSuccess;
              console.log(`[APPROVE WA] Apico: tplSuccess="${tplName}"`);
              if (tplName && vendorBilling?.messageWhatsappSuccess) {
                const totalAmount = parseFloat(getHistoryPayment.totalAmount || 0) +
                  parseFloat(getHistoryPayment.adminFee || 0) +
                  parseFloat(getHistoryPayment.uniqueCode || 0);
                const amount = parseFloat(getHistoryPayment.amount || getMember.price || 0);
                const formatCurrency = (val) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(val);
                let jatuhTempo = "-", tanggalTagihan = "-";
                try {
                  const billingDay = Number(getMember.billingDate) || 1;
                  const dueDateInterval = Number(getMember.dueDateInterval) || 5;
                  const monthYear = getHistoryPayment.monthYear ? DateTime.fromISO(getHistoryPayment.monthYear) : DateTime.now();
                  const safeDay = Math.min(billingDay, monthYear.daysInMonth);
                  const billingDateObj = monthYear.set({ day: safeDay });
                  const dueDate = billingDateObj.plus({ days: dueDateInterval });
                  jatuhTempo = dueDate.setLocale("id").toFormat("dd MMMM yyyy");
                  tanggalTagihan = billingDateObj.setLocale("id").toFormat("dd MMMM yyyy");
                } catch (_) {}
                const replacements = {
                  nama_pelanggan: getMember.user?.name || getMember.name || "-",
                  id_pelanggan: getMember.customerCode || "-",
                  wilayah: getMember.vendorRegion?.name || getMember.vendor_region?.name || "-",
                  odp: getMember.vendor_odp?.name || "-",
                  paket: getMember.vendor_package?.name || "-",
                  harga_paket: formatCurrency(getMember.price || amount),
                  jumlah_tagihan: formatCurrency(amount),
                  total: formatCurrency(totalAmount),
                  ppn: "-",
                  invoice_id: getHistoryPayment.invoiceId,
                  company_name: getCompany?.name || "-",
                  company_email: getCompany?.email || "-",
                  company_whatsapp: getCompany?.whatsappNo || "-",
                  payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${getHistoryPayment.invoiceId}`,
                  contact: getCompany?.email || "-",
                  username: getMember.username || "-",
                  password: getMember.password || "-",
                  jatuh_tempo: jatuhTempo,
                  jatuhtempo: jatuhTempo,
                  jatuhTempo: jatuhTempo,
                  tanggal_tagihan: tanggalTagihan,
                  expired_date: jatuhTempo,
                  status_pembayaran: getHistoryPayment.status === "SUCCESS" ? "Berhasil" : "Pending",
                };

                // Query Apico API untuk dapat jumlah parameter yang benar dari template yang terdaftar
                let paramCount = 0;
                try {
                  const tplResp = await axios.get("https://chat.api.co.id/api/v1/public/templates", {
                    headers: { Authorization: `Bearer ${getDevice.token}` },
                    timeout: 10000,
                  });
                  const apicoTpl = (tplResp.data?.data || []).find(t => t.template_name === tplName);
                  if (apicoTpl?.content) {
                    const ms = apicoTpl.content.match(/\{\{(\d+)\}\}/g) || [];
                    paramCount = ms.reduce((mx, m) => Math.max(mx, parseInt(m.replace(/\D/g, ""), 10) || 0), 0);
                  }
                } catch (_) {}

                // Build parameters matching the count Apico expects, using available replacements
                const currentVars = ApicoTemplateService.parseVariables(vendorBilling.messageWhatsappSuccess);
                const safe = (s) => String(s ?? "-").replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024);
                const count = paramCount || currentVars.length;
                const parameters = [];
                for (let i = 0; i < count; i++) {
                  const key = currentVars[i];
                  const val = key ? (replacements[key] || replacements[key.replace(/\s+/g, "_")] || "-") : "-";
                  parameters.push({ type: "text", text: safe(val) });
                }
                if (parameters.length === 0) {
                  parameters.push({ type: "text", text: safe(messageWa) });
                }

                console.log(`[APPROVE WA] Sending Apico message to ${getMember.whatsappNo}, paramCount=${paramCount}, builtParams=${parameters.length}`);
                const sendResult = await WhatsappClient.sendMessage([{
                  number: getMember.whatsappNo,
                  message: messageWa,
                  parameters,
                  templateName: tplName,
                }], getDevice.token, undefined, getDevice.id);
                console.log(`[APPROVE WA] Apico send result:`, JSON.stringify(sendResult));
              } else {
                console.log(`[PAYMENT NOTIF SKIP] Apico but missing tplSuccess or messageWhatsappSuccess for invoice ${getHistoryPayment.invoiceId}`);
              }
            } else {
              // official, wiku, fonnte — kirim sebagai text biasa
              console.log(`[APPROVE WA] Sending ${deviceType} message to ${getMember.whatsappNo}`);
              const sendResult = await WhatsappClient.sendMessage([{ number: getMember.whatsappNo, message: messageWa }], getDevice.token, undefined, getDevice.id);
              console.log(`[APPROVE WA] ${deviceType} send result:`, JSON.stringify(sendResult));
            }
          } else {
            console.log(`[APPROVE WA] Device not found for whatsappId=${whatsappId}`);
          }
        } else {
          console.log(`[APPROVE WA] No whatsappId available (deviceId=${whatsappDeviceId}, billingModuleId=${vendorBilling?.whatsappModuleId})`);
        }
      } else {
        console.log(`[APPROVE WA] Condition failed: sendMessage=${sendMessage}, isWhatsappSuccess=${vendorBilling?.isWhatsappSuccess}, member=${!!getMember}, whatsappNo=${getMember?.whatsappNo}`);
      }
      getHistoryPayment.dataValues["adminFee"] = 0;
      getHistoryPayment.dataValues["gatewayFee"] = 0;

      if (getMember?.["isolir"]) {
        const getMikrotikConfig = await VendorMikrotik.findOne({
          where: {
            id: Number(getMember.vendor.vendorMikrotikId),
          },
        });

        const clientMikrotik = new RouterOSAPI({
          host: decryptData(getMikrotikConfig.host),
          port: decryptData(getMikrotikConfig.port),
          user: decryptData(getMikrotikConfig.username),
          password: decryptData(getMikrotikConfig.password),
          logging: true,
        });

        try {
          await clientMikrotik.connect();
          await isolateCustomer({
            clientMikrotik: clientMikrotik,
            getMember: getMember,
            connectionType: getMember?.["memberType"],
            isolir: false,
            isDisabled: false,
          });
          await clientMikrotik.close();
        } catch (error) {
          console.log(error);
        }
      }
    }

    let getUser = null;
    if (req["userChildId"]) {
      getUser = await Users.findByPk(req.userChildId);
    }

    const coaDebit = await ChartOfAccount.findByPk(Number(chartOfAccountId));
    if (!coaDebit) {
      return res.json({ success: false, message: "Akun perkiraan tidak ditemukan" });
    }
    const journalResult = await createJournalPaymentSubs(getHistoryPayment.id, coaDebit.accountNo);
    if (!journalResult.success) {
      return res.json({ success: false, message: `Gagal membuat jurnal: ${journalResult.message}` });
    }

    await HistoryPayment.update(
      {
        status: "SUCCESS",
        approveByUserId: getUser ? getUser.id : req.userId,
        approveBy: getUser ? getUser.name : "admin",
        adminFee: 0,
        gatewayFee: 0,
        uniqueCode: 0,
        paymentUrl: null,
        isSettled: true,
        approveDate: DateTime.now()
          .setZone(getCompany.timeZone || "Asia/Jakarta")
          .toFormat("yyyy-MM-dd HH:mm:ss"),
      },
      {
        where: {
          id: paymentId,
        },
      },
    );

    if (req.userChildId) {
      await LogActivity.create({
        title: `${getUser.name} - Menerima Pembayaran ${getHistoryPayment?.name ?? ""}`,
        message: `Invoice <b>${getHistoryPayment.invoiceId}</b> berhasil di terima oleh <b>${getUser.name}</b>`,
        logType: "receive_payment",
        method: "POST",
        payload: JSON.stringify({
          memberId: getHistoryPayment.memberId,
          name: getHistoryPayment.name,
          invoiceId: getHistoryPayment.invoiceId,
        }),
        action: "receive",
        icon: "bi bi-cash",
        severity: "success",
        userId: req.userId,
      });
    }

    return res.json({
      success: true,
      message: "Pembayaran berhasil di terima",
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

export const deleteMultipleInvoice = async (req, res) => {
  try {
    const { invoiceIds } = req.body;
    await HistoryPayment.destroy({
      where: {
        id: {
          [Op.in]: invoiceIds,
        },
      },
    });

    await JournalVoucher.destroy({
      where: {
        referenceTable: "history_payment",
        referenceId: {
          [Op.in]: invoiceIds,
        },
      },
    });

    return res.json({
      success: true,
      message: "Invoice berhasil di hapus",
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

export const approveMultipleInvoice = async (req, res) => {
  try {
    const {
      invoiceIds,
      chartOfAccountId,
      sendMessage = false,
      message = "",
      whatsappDeviceId = null,
      includeUniqueCode = true,
    } = req.body;

    if (!chartOfAccountId) {
      return res.json({
        success: false,
        message: "Akun perkiraan wajib di isi",
      });
    }

    // Get WhatsApp device if sendMessage is enabled
    let whatsappDevice = null;
    let companyInfo = null;
    if (sendMessage && whatsappDeviceId) {
      whatsappDevice = await WhatsappModule.findByPk(whatsappDeviceId);
      if (whatsappDevice) {
        companyInfo = await CompanyInformation.findOne({
          where: { userId: whatsappDevice.userId },
        });
      }
    }

    let getUser = null;
    if (req["userChildId"]) {
      getUser = await Users.findByPk(req.userChildId);
    }

    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    // Get COA for journal FIRST
    const coaDebit = await ChartOfAccount.findByPk(chartOfAccountId);
    if (!coaDebit) {
      return res.json({ success: false, message: "Akun perkiraan tidak ditemukan" });
    }

    // Get all invoices with details
    const getAllInvoice = await HistoryPayment.findAll({
      where: {
        id: {
          [Op.in]: invoiceIds,
        },
      },
      include: [
        {
          model: HistoryPaymentDetail,
        },
      ],
    });

    // Get all members with Vendor and User info
    const getMemberList = await Member.findAll({
      where: {
        id: {
          [Op.in]: getAllInvoice.map((item) => item.memberId),
        },
      },
      include: [
        {
          model: Vendor,
        },
        {
          model: Users,
        },
      ],
    });

    // Create a map for quick member lookup
    const memberMap = {};
    getMemberList.forEach((member) => {
      memberMap[member.id] = member;
    });

    // Process each invoice
    for (let i = 0; i < getAllInvoice.length; i++) {
      const invoice = getAllInvoice[i];
      const getMember = memberMap[invoice.memberId];

      if (getMember) {
        // Create journal FIRST, before any side effects
        const journalResult = await createJournalPaymentSubs(invoice.id, coaDebit.accountNo);
        if (!journalResult.success) {
          return res.json({ success: false, message: `Gagal membuat jurnal untuk ${invoice.invoiceId}: ${journalResult.message}` });
        }

        // Send push notification to member
        const messageMember = {
          icon: "success",
          title: `Pembayaran Diterima`,
          message: `Pembayaran ${invoice.invoiceId} Berhasil di terima.`,
          type: "notif",
          isStore: false,
          store: [],
        };

        sendNotifUser([getMember.userId], messageMember);

        // Send app notification
        sendNotification({
          title: `Pembayaran ${invoice.invoiceId} Sukses`,
          description: `Terimakasih ${
            getMember.user?.name || ""
          } telah melakukan pembayaran, silahkan lakukan pengecekan di menu riwayat transaksi.`,
          slug: "payment_subscription",
          payload: JSON.stringify(invoice),
          route: "/member_payment?mobile=t&code=" + invoice.invoiceId,
          userId: getMember.userId,
        });

        // Send WhatsApp message via scheduler queue
        if (
          sendMessage &&
          whatsappDevice &&
          getMember?.whatsappNo &&
          companyInfo
        ) {
          try {
            // Replace placeholders in message
            let formattedMessage = message
              .replace(/\[nama_pelanggan\]/g, getMember.user?.name || "")
              .replace(/\[kode_pelanggan\]/g, getMember.customerCode || "")
              .replace(/\[invoice_id\]/g, invoice.invoiceId || "")
              .replace(
                /\[jumlah\]/g,
                new Intl.NumberFormat("id-ID", {
                  style: "currency",
                  currency: "IDR",
                  maximumFractionDigits: 0,
                }).format(
                  includeUniqueCode
                    ? invoice.totalAmount
                    : (parseFloat(invoice.totalAmount || 0) - parseFloat(invoice.uniqueCode || 0))
                ),
              );

            // Get template name for apico/general WABA device
            let tplName = null;
            if (whatsappDevice.deviceType === "apico" || (whatsappDevice.deviceType === "general" && whatsappDevice.isWaba)) {
              try {
                const vBilling = await VendorBilling.findOne({
                  where: { userId: req.userId },
                  attributes: ["tplSuccess"],
                  raw: true,
                });
                tplName = vBilling?.tplSuccess || null;
              } catch (_) {}
            }

            if (whatsappDevice.deviceType === "apico" || (whatsappDevice.deviceType === "general" && whatsappDevice.isWaba)) {
              if (!tplName) {
                console.log(`[MULTI PAYMENT NOTIF SKIP] No tplSuccess for apico device`);
              } else {
                // Ambil billing config lengkap untuk build replacements
                let vBillingFull = null;
                try {
                  vBillingFull = await VendorBilling.findOne({
                    where: { userId: req.userId },
                    raw: true,
                  });
                } catch (_) {}

                const templateMessage = vBillingFull?.messageWhatsappSuccess || "";
                const totalAmount = parseFloat(invoice.totalAmount || 0) +
                  parseFloat(invoice.adminFee || 0) +
                  parseFloat(invoice.uniqueCode || 0);
                const invAmount = parseFloat(invoice.amount || getMember.price || 0);
                const fmtCurrency = (val) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(val);
                let jatuhTempo = "-", tanggalTagihan = "-";
                try {
                  const billingDay = Number(getMember.billingDate) || 1;
                  const dueDateInterval = Number(getMember.dueDateInterval) || 5;
                  const monthYear = invoice.monthYear ? DateTime.fromISO(invoice.monthYear) : DateTime.now();
                  const safeDay = Math.min(billingDay, monthYear.daysInMonth);
                  const billingDateObj = monthYear.set({ day: safeDay });
                  const dueDate = billingDateObj.plus({ days: dueDateInterval });
                  jatuhTempo = dueDate.setLocale("id").toFormat("dd MMMM yyyy");
                  tanggalTagihan = billingDateObj.setLocale("id").toFormat("dd MMMM yyyy");
                } catch (_) {}
                const replacements = {
                  nama_pelanggan: getMember.user?.name || getMember.name || "-",
                  id_pelanggan: getMember.customerCode || "-",
                  wilayah: getMember.vendorRegion?.name || getMember.vendor_region?.name || "-",
                  odp: getMember.vendor_odp?.name || "-",
                  paket: getMember.vendor_package?.name || "-",
                  harga_paket: fmtCurrency(getMember.price || invAmount),
                  jumlah_tagihan: fmtCurrency(invAmount),
                  total: fmtCurrency(totalAmount),
                  ppn: "-",
                  invoice_id: invoice.invoiceId,
                  company_name: companyInfo?.name || "-",
                  company_email: companyInfo?.email || "-",
                  company_whatsapp: companyInfo?.whatsappNo || "-",
                  payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${invoice.invoiceId}`,
                  contact: companyInfo?.email || "-",
                  username: getMember.username || "-",
                  password: getMember.password || "-",
                  jatuh_tempo: jatuhTempo,
                  jatuhtempo: jatuhTempo,
                  jatuhTempo: jatuhTempo,
                  tanggal_tagihan: tanggalTagihan,
                  expired_date: jatuhTempo,
                  status_pembayaran: invoice.status === "SUCCESS" ? "Berhasil" : "Pending",
                };

                // Query Apico API untuk dapat jumlah parameter yang benar
                let paramCount = 0;
                try {
                  const tplResp = await axios.get("https://chat.api.co.id/api/v1/public/templates", {
                    headers: { Authorization: `Bearer ${whatsappDevice.token}` },
                    timeout: 10000,
                  });
                  const apicoTpl = (tplResp.data?.data || []).find(t => t.template_name === tplName);
                  if (apicoTpl?.content) {
                    const ms = apicoTpl.content.match(/\{\{(\d+)\}\}/g) || [];
                    paramCount = ms.reduce((mx, m) => Math.max(mx, parseInt(m.replace(/\D/g, ""), 10) || 0), 0);
                  }
                } catch (_) {}

                // Build parameters matching the count Apico expects
                const currentVars = ApicoTemplateService.parseVariables(templateMessage);
                const safe = (s) => String(s ?? "-").replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024);
                const count = paramCount || currentVars.length;
                const parameters = [];
                for (let vi = 0; vi < count; vi++) {
                  const key = currentVars[vi];
                  const val = key ? (replacements[key] || replacements[key.replace(/\s+/g, "_")] || "-") : "-";
                  parameters.push({ type: "text", text: safe(val) });
                }
                if (parameters.length === 0) {
                  parameters.push({ type: "text", text: safe(formattedMessage) });
                }

                console.log(`[MULTI APPROVE WA] Member ${getMember.id}, paramCount=${paramCount}, builtParams=${parameters.length}`);
                const target = [
                  {
                    number: getMember.whatsappNo,
                    message: formattedMessage,
                    parameters,
                    templateName: tplName,
                  },
                ];
                WhatsappClient.sendMessage(
                  target,
                  whatsappDevice.token,
                  undefined,
                  whatsappDevice.id,
                ).catch((err) => {
                  console.error(
                    `[APICO PAYMENT NOTIF ERROR] Member ${getMember.id}:`,
                    err.message,
                  );
                });
              }
            } else if (whatsappDevice.deviceType === "official") {
              console.log(`[MULTI PAYMENT NOTIF SKIP] Official device without success template`);
            } else {
              // Scanner tetap gunakan queue job dengan delay
              createJobsWhatsappBroadcast({
                companyId: companyInfo.vendorCode,
                token: whatsappDevice.token,
                body: [
                  {
                    number: getMember.whatsappNo,
                    message: formattedMessage,
                  },
                ],
              });
            }
          } catch (waError) {
            console.log(`[WA ERROR] Member ${getMember.id}:`, waError.message);
          }
        }

        // Handle isolir removal for this member
        if (getMember.isolir && getMember.vendor?.vendorMikrotikId) {
          try {
            const getMikrotikConfig = await VendorMikrotik.findOne({
              where: {
                id: Number(getMember.vendor.vendorMikrotikId),
              },
            });

            if (getMikrotikConfig) {
              const clientMikrotik = new RouterOSAPI({
                host: decryptData(getMikrotikConfig.host),
                port: decryptData(getMikrotikConfig.port),
                user: decryptData(getMikrotikConfig.username),
                password: decryptData(getMikrotikConfig.password),
                logging: true,
              });

              await clientMikrotik.connect();
              await isolateCustomer({
                clientMikrotik: clientMikrotik,
                getMember: getMember,
                connectionType: getMember.memberType,
                redirectUrl: "203.194.112.96",
                isolir: false,
                isDisabled: false,
              });
              await clientMikrotik.close();
            }
          } catch (error) {
            console.log(
              `[ISOLIR ERROR] Member ${getMember.id}:`,
              error.message,
            );
          }
        }

        // Update member status and rolling date
        const dataUpdateMember = {
          isolir: false,
        };

        if (getMember.billingType === "rolling") {
          dataUpdateMember["billingDate"] = DateTime.now()
            .setZone("Asia/Jakarta")
            .toFormat("dd");
        }

        await Member.update(dataUpdateMember, {
          where: {
            id: getMember.id,
          },
        });
      }
    }

    // All journals created - update status SUCCESS
    await HistoryPayment.update(
      {
        status: "SUCCESS",
        approveByUserId: getUser ? getUser.id : req.userId,
        approveBy: getUser ? getUser.name : "admin",
        adminFee: 0,
        gatewayFee: 0,
        uniqueCode: 0,
        paymentUrl: null,
        isSettled: true,
        approveDate: DateTime.now()
          .setZone(getCompany.timeZone || "Asia/Jakarta")
          .toFormat("yyyy-MM-dd HH:mm:ss"),
      },
      {
        where: {
          id: {
            [Op.in]: invoiceIds,
          },
        },
      },
    );

    return res.json({
      success: true,
      message: `${invoiceIds.length} pembayaran berhasil di terima`,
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
