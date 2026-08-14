import { DateTime } from "luxon";
import Member from "../../models/Member.js";
import { RouterOSAPI } from "node-routeros";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import Users from "../../models/Users.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { Op, Sequelize } from "sequelize";
import db from "../../config/database.js";
import VendorPackage from "../../models/VendorPackage.js";
import {
  cekPackagesVendors,
  decryptData,
  generateInvoiceIDCustomer,
  isolateCustomer,
  deleteUserMikrotik,
  generateJournalNumber,
  paramsLogins,
  formatUptime,
} from "../../helper/HelperAll.js";
import VendorOdp from "../../models/vendorOdp.js";
import * as Sentry from "@sentry/node";
import Vendor from "../../models/Vendor.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import AccountList from "../../models/AccountList.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import {
  uploadToGallery,
  deleteFromGallery,
} from "../../helper/GalleryHelper.js";
import MemberAttachment from "../../models/MemberAttachment.js";
import VendorRegion from "../../models/VendorRegion.js";
import VendorBilling from "../../models/VendorBilling.js";
import HistoryPaymentDetail from "../../models/HistoryPaymentDetail.js";
import TaxMasters from "../../models/TaxModule.js";
import MemberSession from "../../models/MemberSession.js";
import DiscountMasters from "../../models/DiscountMasters.js";
import { calculateInvoiceDiscount } from "../../helper/InvoiceDiscountHelper.js";
import MemberBandwidthUsage from "../../models/MemberBandwidthUsage.js";
import InventoryStock from "../../models/InventoryStock.js";
import InventoryMutation from "../../models/InventoryMutation.js";
import InventoryItem from "../../models/InventoryItem.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import {
  parseExcelFile,
  transformExcelData,
  validateExcelHeaders,
  validateExcelRow,
  sanitizeUsername,
  generateAutoEmail,
  isValidEmail,
  getVendorPackageIdByProfile,
  checkDuplicateUsername,
  checkDuplicateEmail,
  parseBoolean,
} from "../../helper/ExcelHelper.js";
import UserPermissions from "../../models/UserPermissions.js";
import RadiusAuthLog from "../../models/RadiusAuthLog.js";
import AiCustomerAnalysisService from "../../services/AiCustomerAnalysisService.js";

dotenv.config();

const formatToDate = (val) => {
  if (!val || val === "0000-00-00" || val === "Invalid DateTime" || val === "Invalid Date") return null;
  // Try ISO first
  let dt = DateTime.fromISO(val);
  if (!dt.isValid) {
    // Fallback to JS Date parsing for strings like "Sun May 17 2026..."
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      dt = DateTime.fromJSDate(d);
    }
  }
  return dt.isValid ? dt.toFormat("yyyy-MM-dd") : null;
};

const buildOrderClause = (sortKey, sortOrder, defaultBillingDate) => {
  // Jika sortKey mengandung titik (.), berarti sorting dari tabel relasi
  if (sortKey.includes(".")) {
    const parts = sortKey.split(".");

    if (parts.length === 2) {
      const [association, column] = parts;

      const modelMap = {
        user: Users,
        vendor_package: VendorPackage,
        vendorRegion: VendorRegion,
        tax_master: TaxMasters,
        discount_master: DiscountMasters,
        vendor_odp: VendorOdp,
        sales: Users,
      };

      if (modelMap[association]) {
        return [[association, column, sortOrder]];
      }
    }
  }

  const q = (col) => `\`member\`.\`${col}\``;

  // Handle columns in Member table with special logic
  if (sortKey === "billingDate") {
    return [
      [
        Sequelize.literal(
          `CAST(COALESCE(NULLIF(${q("billingDate")}, ''), ${defaultBillingDate || 1}) AS UNSIGNED)`,
        ),
        sortOrder,
      ],
    ];
  }

  if (sortKey === "dueDateInterval" || sortKey === "dueDate") {
    const currentMonthYear = DateTime.now().toFormat("yyyy-MM");
    return [
      [
        Sequelize.literal(
          `DAY(DATE_ADD(STR_TO_DATE('${currentMonthYear}-01', '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(${q("billingDate")}, ''), ${defaultBillingDate || 1}) AS SIGNED) - 1 + CAST(COALESCE(${q("dueDateInterval")}, 0) AS SIGNED)) DAY))`,
        ),
        sortOrder,
      ],
    ];
  }

  if (sortKey === "isolirInterval" || sortKey === "suspendDate") {
    const currentMonthYear = DateTime.now().toFormat("yyyy-MM");
    return [
      [
        Sequelize.literal(
          `DAY(DATE_ADD(STR_TO_DATE('${currentMonthYear}-01', '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(${q("billingDate")}, ''), ${defaultBillingDate || 1}) AS SIGNED) - 1 + CAST(COALESCE(${q("dueDateInterval")}, 0) AS SIGNED) + CAST(COALESCE(${q("isolirInterval")}, 0) AS SIGNED)) DAY))`,
        ),
        sortOrder,
      ],
    ];
  }

  // Default: sorting dari tabel utama (Member)
  return [[sortKey, sortOrder]];
};

export const listMember = async (req, res) => {
  try {
    const {
      page,
      pageSize = 10,
      search,
      isolir,
      field,
      vendorMikrotikId,
      sortKey = "createdAt",
      sortOrder = "DESC",
      isOdp,
      vendorPackageId = null,
      vendorRegionId,
      isConnected,
      status,
      billingDate,
      dueDate,
      suspendDate,
      service,
    } = req.query;

    const billing = await VendorBilling.findOne({
      where: { userId: req.userId },
    });
    const defaultBillingDate = billing?.billingDate || 1;
    const currentMonthYear = DateTime.now().toFormat("yyyy-MM");

    /* ==============================
     * 1. BASE WHERE (CENTRALIZED)
     * ============================== */
    const baseWhere = {};

    if (billingDate) {
      if (typeof billingDate === "string" && billingDate.includes("_")) {
        const [start, end] = billingDate.split("_").map(Number);
        if (start <= end) {
          baseWhere.billingDate = { [Op.between]: [start, end] };
        } else {
          baseWhere.billingDate = {
            [Op.or]: [{ [Op.gte]: start }, { [Op.lte]: end }],
          };
        }
      } else {
        baseWhere.billingDate = billingDate;
      }
    }
    console.log(req.regionAccessList,'ini dia gaes')
    if (dueDate) {
      baseWhere[Op.and] = baseWhere[Op.and] || [];
      const dueDateLiteral = Sequelize.literal(
        `DAY(DATE_ADD(STR_TO_DATE('${currentMonthYear}-01', '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(member.billingDate, ''), ${defaultBillingDate}) AS SIGNED) - 1 + CAST(COALESCE(member.dueDateInterval, 0) AS SIGNED)) DAY))`,
      );

      if (typeof dueDate === "string" && dueDate.includes("_")) {
        const [start, end] = dueDate.split("_").map(Number);
        if (start <= end) {
          baseWhere[Op.and].push(
            Sequelize.where(dueDateLiteral, { [Op.between]: [start, end] }),
          );
        } else {
          baseWhere[Op.and].push({
            [Op.or]: [
              Sequelize.where(dueDateLiteral, { [Op.gte]: start }),
              Sequelize.where(dueDateLiteral, { [Op.lte]: end }),
            ],
          });
        }
      } else {
        baseWhere[Op.and].push(Sequelize.where(dueDateLiteral, dueDate));
      }
    }

    if (suspendDate) {
      baseWhere[Op.and] = baseWhere[Op.and] || [];
      const suspendDateLiteral = Sequelize.literal(
        `DAY(DATE_ADD(STR_TO_DATE('${currentMonthYear}-01', '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(member.billingDate, ''), ${defaultBillingDate}) AS SIGNED) - 1 + CAST(COALESCE(member.dueDateInterval, 0) AS SIGNED) + CAST(COALESCE(member.isolirInterval, 0) AS SIGNED)) DAY))`,
      );

      if (typeof suspendDate === "string" && suspendDate.includes("_")) {
        const [start, end] = suspendDate.split("_").map(Number);
        if (start <= end) {
          baseWhere[Op.and].push(
            Sequelize.where(suspendDateLiteral, { [Op.between]: [start, end] }),
          );
        } else {
          baseWhere[Op.and].push({
            [Op.or]: [
              Sequelize.where(suspendDateLiteral, { [Op.gte]: start }),
              Sequelize.where(suspendDateLiteral, { [Op.lte]: end }),
            ],
          });
        }
      } else {
        baseWhere[Op.and].push(Sequelize.where(suspendDateLiteral, suspendDate));
      }
    }

    if (status !== undefined && status !== "") {
      baseWhere.status = Number(status);
    }

    if (isConnected === "true" || isConnected === "false") {
      baseWhere.isConnected = isConnected === "true";
    }

    if (isolir === "true" || isolir === "false") {
      baseWhere.isolir = isolir === "true";
    } else if (isolir === "disable") {
      baseWhere.status = 0;
    }

    if (vendorPackageId) {
      baseWhere.vendorPackageId = {
        [Op.in]: vendorPackageId.toString().split(","),
      };
    }

    if (vendorRegionId != "" && vendorRegionId != null) {
      baseWhere.vendorRegionId = {
        [Op.in]: vendorRegionId.toString().split(","),
      };
    }

    if (service) {
      baseWhere.memberType = service;
    }

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req.userChildId || req.userId,
      },
      raw: true,
      nest: true,
    });

    const companyInfo = await CompanyInformation.findOne({ where: { userId: req.userId } });
    const totalRegions = companyInfo ? await VendorRegion.count({ where: { companyInformationId: companyInfo.id } }) : 0;

    // Region Access Control for Sub-Users
    if (req.userChildId && req.roleName != "Full Admin" && totalRegions > 0) {
      const allowedRegions = getPermission?.regionAccessList
        ? String(getPermission.regionAccessList).split(",").map(Number)
        : []; // Fallback ke elemen tidak valid agar tidak merusak SQL (NaN) jika tidak punya akses wilayah

      if (baseWhere?.vendorRegionId) {
        const currentRegions = vendorRegionId.toString().split(",").map(Number);
        const intersectedRegions = currentRegions.filter((id) =>
          allowedRegions.includes(id),
        );
        baseWhere.vendorRegionId = {
          [Op.in]: intersectedRegions.length > 0 ? intersectedRegions : [],
        };
      } else {
        baseWhere.vendorRegionId = {
          [Op.or]: [
            { [Op.in]: allowedRegions.length > 0 ? allowedRegions : [-1] },
            { [Op.is]: null },
            { [Op.eq]: 0 },
            { [Op.eq]: "" }
          ]
        };
      }
    }

    if (isOdp === "false") {
      baseWhere.vendorOdpId = null;
    } else if (isOdp === "true") {
      baseWhere.vendorOdpId = { [Op.not]: null };
    }

    /* ==============================
     * 2. SEARCH
     * ============================== */
    if (search) {
      baseWhere[Op.or] = [
        { customerCode: { [Op.like]: `%${search}%` } },
        { username: { [Op.like]: `%${search}%` } },
        { whatsappNo: { [Op.like]: `%${search}%` } },
        { profile: { [Op.like]: `%${search}%` } },
        { "$user.name$": { [Op.like]: `%${search}%` } },
        { "$user.email$": { [Op.like]: `%${search}%` } },
        {
          memberType: {
            [Op.like]: `%${
              search.trim().toLowerCase() === "pppoe" ? "ppoe" : search
            }%`,
          },
        },
      ];
    }

    /* ==============================
     * 3. INCLUDE
     * ============================== */
    const include = [
      {
        model: Vendor,
        required: true,
        attributes: ["id", "name", "vendorMikrotikId"],
        where: {
          userId: req.userId,
          ...(vendorMikrotikId && vendorMikrotikId !== "Semua"
            ? { vendorMikrotikId }
            : {}),
        },
        include: {
          model: VendorMikrotik,
          required: false,
          attributes: ["id", "name", "host_remote_router", "dstPort"],
        },
      },
      {
        model: Users,
        as: "user",
        required: true,
        attributes: ["name", "email", "imageProfile"], // Hapus imageProfile karena datanya sangat besar (Base64)
      },
      {
        model: VendorPackage,
        required: false,
        attributes: ["name", "price"],
      },
      { model: VendorOdp, required: false },
      { model: MemberAttachment, required: false },
      { model: VendorRegion, as: "vendorRegion", required: false },
      { model: TaxMasters, required: false },
      { model: DiscountMasters, required: false },
      {
        model: MemberSession,
        required: false,
        attributes: [
          "id",
          "memberType",
          "ipAddress",
          "rxBytes",
          "txBytes",
          "uptime",
        ],
      },
      {
        model: Users,
        as: "sales",
        required: false,
        attributes: ["name"],
      },
      {
        model: Member,
        as: "relatedMember",
        required: false,
        attributes: ["id", "customerCode", "memberId"],
        include: [
          {
            model: Users,
            as: "user",
            attributes: ["name"],
          },
        ],
      },
      {
        model: InventoryStock,
        include: [{ model: InventoryItem }],
        required: false,
      },
    ];

    /* ==============================
     * 4. BILLING LOGIC & ORDER (SAFE)
     * ============================== */
    const queryOptions = {
      where: baseWhere,
      include,
      order: buildOrderClause(sortKey, sortOrder, defaultBillingDate),
      distinct: true,
      subQuery: false,
    };

    if (field) {
      queryOptions.attributes = field.split(",");
    }

    if (page) {
      queryOptions.limit = Number(pageSize);
      queryOptions.offset = (Number(page) - 1) * Number(pageSize);
    }

    /* ==============================
     * 6. FREE PACKAGE LIMIT
     * ============================== */
    const vendorSubscription = await VendorSubscription.findOne({
      where: { userId: req.userId },
      include: { model: Package },
    });

    if (!page && vendorSubscription?.package?.slug === "free") {
      queryOptions.limit = vendorSubscription.maxCustomer;
    }

    /* ==============================
     * 7. MAIN QUERY
     * ============================== */
    const data = await Member.findAndCountAll(queryOptions);

    /* ==============================
     * 8. BILLING LOGIC
     * ============================== */
    if (billing) {
      for (const row of data.rows) {
        const billingDay = row.billingDate || billing.billingDate;

        const baseDate = DateTime.fromObject({
          year: DateTime.now().year,
          month: DateTime.now().month,
          day: billingDay,
        });

        row.dataValues.billingDate = billingDay;

        if (row.dueDateInterval) {
          row.dataValues.dueDate = baseDate
            .plus({ days: Number(row.dueDateInterval) || 0 })
            .toFormat("dd");
        }

        if (row.isolirInterval !== null && row.isolirInterval !== undefined) {
          row.dataValues.suspendDate = baseDate
            .plus({
              days: Number(row.dueDateInterval) + Number(row.isolirInterval),
            })
            .toFormat("dd");
        }
      }
    }

    /* ==============================
     * 9. SUMMARY COUNTS (RESPECT ALL FILTERS)
     * ============================== */
    // Create baseCountWhere that excludes only the fields we're counting by
    const baseCountWhere = { ...baseWhere };
    delete baseCountWhere.status;
    delete baseCountWhere.isolir;
    delete baseCountWhere.isConnected;

    const vendorIncludeForCount = {
      model: Vendor,
      required: true,
      where: {
        userId: req.userId,
        ...(vendorMikrotikId && vendorMikrotikId !== "Semua"
          ? { vendorMikrotikId }
          : {}),
      },
    };

    const countInclude = [vendorIncludeForCount];
    if (search) {
      countInclude.push({
        model: Users,
        as: "user",
        required: true,
        attributes: [],
      });
    }

    const [
      totalMember,
      countActiveMember,
      countIsolir,
      countDisconnect,
      countDisable,
    ] = await Promise.all([
      Member.count({ where: baseCountWhere, include: countInclude }),
      Member.count({
        where: {
          ...baseCountWhere,
          status: 1,
          isConnected: true,
          isolir: false,
        },
        include: countInclude,
      }),
      Member.count({
        where: { ...baseCountWhere, status: 1, isolir: true },
        include: countInclude,
      }),
      Member.count({
        where: {
          ...baseCountWhere,
          status: 1,
          isConnected: false,
          isolir: false,
        },
        include: countInclude,
      }),
      Member.count({
        where: { ...baseCountWhere, status: 0 },
        include: countInclude,
      }),
    ]);

    /* ==============================
     * 10. RESPONSE
     * ============================== */
    return res.json({
      success: true,
      data,
      totalMember,
      countActiveMember,
      countIsolir,
      countDisconnect,
      countDisable,
      billingActive: billing?.isActive || false,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const detailMember = async (req, res) => {
  try {
    const id = req.params.id;

    const detail = await Member.findOne({
      where: {
        customerCode: id,
      },
      include: [
        {
          model: VendorPackage,
        },
        {
          model: Users,
          attributes: ["id", "name", "email", "role", "imageProfile"],
        },
        {
          model: Vendor,
          attributes: ["id", "name", "vendorMikrotikId", "vendorCode"],
          include: {
            model: VendorMikrotik,
            attributes: ["name"],
          },
        },
        {
          model: AccountList,
          required: false,
        },
        {
          model: MemberAttachment,
          required: false,
        },
        {
          model: VendorRegion,
          as: "vendorRegion",
        },
        {
          model: MemberBandwidthUsage,
        },
        {
          model: TaxMasters,
        },
        {
          model: DiscountMasters,
        },
        {
          model: VendorOdp,
          required: false,
        },
        {
          model: Users,
          as: "sales",
          required: false,
          attributes: ["id", "name"],
        },
        {
          model: Member,
          as: "relatedMember",
          required: false,
          attributes: ["id", "customerCode", "memberId"],
          include: [
            {
              model: Users,
              as: "user",
              attributes: ["name"],
            },
          ],
        },
        {
          model: InventoryStock,
          include: [{ model: InventoryItem }],
          required: false,
        },
      ],
    });

    const data = detail ? detail.get({ plain: true }) : null;
    if (data && data.inventory_stocks && data.inventory_stocks.length > 0) {
      const currentStock = data.inventory_stocks[0];
      data.inventoryStockId = currentStock.id;
      data.inventoryItemId = currentStock.itemId;
      data.inventoryItem = currentStock.inventory_item;
    }

    return res.json({
      success: true,
      data: data,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

const formatToDigits = (number) => {
  let cleaned = String(number).replace(/\D/g, "");
  if (cleaned.startsWith("62")) return "0" + cleaned.slice(2);
  return cleaned;
};

export const createMember = async (req, res) => {
  let validateData = [];
  let {
    name,
    username,
    password,
    email,
    whatsappNo,
    vendorPackageId,
    price,
    profile,
    hotspotId,
    isNewUser,
    vendorOdpId,
    useRadius,
    memberType,
    address,
    billingDate,
    billingTime,
    mikrotikSelect,
    vendorRegionId = null,
    nik,
    latitude,
    autoSuspend,
    longitude,
    taxable,
    inclusiveTax,
    taxMasterId,
    billingType,
    dueDateInterval,
    isolirInterval,
    discountMasterId,
    discountStartDate,
    registeredDate,
    installationDate,
    customerType,
    createInvoice,
    installationFee,
    salesId,
    accountPassword,
    remotePort,
    inventoryStockId,
    coaAccountId,
    inventoryItemId,
    odpPort,
    memberId,
    uniqueCodes,
  } = req.body;

  // Normalize booleans
  const toBool = (val) => val === true || val === "true";
  const isNewUserBool = toBool(isNewUser);
  const useRadiusBool = toBool(useRadius);
  const taxableBool = toBool(taxable);
  const inclusiveTaxBool = toBool(inclusiveTax);
  const autoSuspendBool = toBool(autoSuspend);
  const createInvoiceBool = createInvoice === undefined ? true : toBool(createInvoice);

  // Start transaction for atomic operations
  const transaction = await db.transaction();
  let mikrotikUserCreated = false;
  let createdMikrotikUsername = null;
  let clientMikrotik = null;

  try {
    // return res.json(req.body)
    const files = req.files || {};
    const { imageHomeFile, ...docs } = files;
    const documentListData = parseDocumentList(req.body);

    const documentList = Object.keys(docs)
      .filter((key) => key.startsWith("documentList"))
      .map((key) => docs[key]);

    const salt = await bcrypt.genSalt();
    let ODP = null;

    if (vendorOdpId) {
      ODP = await VendorOdp.findOne({
        where: {
          id: vendorOdpId,
        },
        transaction,
      });

      if (!ODP) {
        await transaction.rollback();
        return res.json({
          success: false,
          message: "ODP tidak ditemukan",
        });
      }

      if (ODP.type !== "odp") {
        await transaction.rollback();
        return res.json({
          success: false,
          message: "Pelanggan hanya dapat dihubungkan ke ODP, bukan ODC",
        });
      }

      if (ODP.portUsed >= ODP.totalPort && !odpPort) {
        validateData.push({
          message: "Port ODP sudah penuh",
          path: "vendorOdpId",
        });
      }

      if (odpPort) {
        if (odpPort < 1 || odpPort > ODP.totalPort) {
          validateData.push({
            message: `Nomor port harus antara 1 sampai ${ODP.totalPort}`,
            path: "odpPort",
          });
        }

        const existingPortMember = await Member.findOne({
          where: {
            vendorOdpId: vendorOdpId,
            odpPort: odpPort,
          },
          transaction,
        });

        if (existingPortMember) {
          validateData.push({
            message: `Port ${odpPort} sudah digunakan oleh ${existingPortMember.username}`,
            path: "odpPort",
          });
        }
      }
    }

    if (memberType == "static") {
      profile = null;
    }

    const getMikrotikConfig = await VendorMikrotik.findOne({
      where: {
        id: mikrotikSelect,
      },
      raw: true,
      nest: true,
    });

    const cekMember = await Member.findOne({
      where: {
        username: username,
      },
      include: {
        model: Vendor,
        required: true,
        where: {
          vendorMikrotikId: Number(mikrotikSelect),
        },
      },
    });

    // return res.json(isNewUser)

    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: mikrotikSelect,
      },
    });

    if (cekMember) {
      validateData.push({
        message: "Username sudah terdaftar",
        path: isNewUserBool ? "username" : "account",
      });
    }

    const cekPermission = await cekPackagesVendors({
      userId: req.userId,
      name: "member_cerate",
      useRadius: useRadiusBool,
    });

    if (!cekPermission.success) {
      await transaction.rollback();
      return res.json({
        success: cekPermission.success,
        message: cekPermission.message,
      });
    }

    if (taxableBool && !taxMasterId) {
      await transaction.rollback();
      return res.json({
        success: false,
        message: "Tipe Pajak wajib di isi",
      });
    }

    if (!vendorPackageId) {
      validateData.push({
        message: `Paket wajib di isi`,
        path: "vendorPackage",
      });
    }

    const cekEmail = await Users.findOne({
      where: {
        email: email,
      },
      raw: true,
      nest: true,
    });

    if (cekEmail) {
      validateData.push({
        message: "Email sudah terdaftar",
        path: "email",
      });
    }

    if (!name) {
      validateData.push({
        message: "Nama wajib di isi",
        path: "name",
      });
    }

    if (!whatsappNo) {
      validateData.push({
        message: "Nomor telepon wajib di isi",
        path: "whatsappNo",
      });
    }

    if (!password && memberType != "static") {
      validateData.push({
        message: "Password jaringan wajib di isi",
        path: "password",
      });
    }

    // return res.json(validateData)
    if (validateData.length > 0) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    if (uniqueCodes) {
      const companyInfo = await CompanyInformation.findOne({
        where: { userId: req.userId },
        attributes: ["id"],
        transaction,
      });

      const vendors = await Vendor.findAll({
        where: { companyInformationId: companyInfo?.id },
        attributes: ["id"],
        raw: true,
        transaction,
      });

      const vendorIds = vendors.map((v) => v.id);

      const existingUniqueCodes = await Member.findOne({
        where: {
          vendorId: { [Op.in]: vendorIds },
          uniqueCodes: uniqueCodes.toString(),
        },
        transaction,
      });

      if (existingUniqueCodes) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          message: "SequelizeValidationError",
          error: [
            {
              message: `Kode unik ${uniqueCodes} sudah digunakan oleh pelanggan lain`,
              path: "uniqueCodes",
            },
          ],
        });
      }
    }

    // Validate mikrotik config early before any operations
    if (!getMikrotikConfig) {
      await transaction.rollback();
      return res.json({
        success: false,
        message: "Belum ada konfigurasi router",
      });
    }

    let hotspotIds = hotspotId;

    // Generate email if empty and validate uniqueness
    let finalEmail = email;
    if (email == "") {
      finalEmail = generateRandomEmail(sanitizeUsername(username));
      // Check if generated email already exists
      const checkGeneratedEmail = await Users.findOne({
        where: { email: finalEmail },
        raw: true,
      });
      if (checkGeneratedEmail) {
        // Regenerate with different random suffix
        finalEmail = generateRandomEmail(
          sanitizeUsername(username) + "_" + Date.now(),
        );
      }
    }

    let dataCreate = {
      name: name,
      email: finalEmail,
      password: await bcrypt.hash(accountPassword || password, salt),
      verifiedAt: new Date(),
      role: "member",
    };

    if (isNewUser == "true" && useRadius == "false" && memberType != "static") {
      if (vendorPackageId) {
        const getPackages = await VendorPackage.findByPk(
          Number(vendorPackageId),
        );
        if (!profile || profile == "") {
          await transaction.rollback();
          return res.json({
            success: false,
            message: `Mapping profile belum di buat di paket ${getPackages.name}`,
          });
        }
      }

      clientMikrotik = new RouterOSAPI({
        host: decryptData(getMikrotikConfig.host),
        port: decryptData(getMikrotikConfig.port),
        user: decryptData(getMikrotikConfig.username),
        password: decryptData(getMikrotikConfig.password),
        logging: true,
      });
      try {
        await clientMikrotik.connect();
        let createUsers = null;
        if (memberType === "hotspot") {
          createUsers = await clientMikrotik.write("/ip/hotspot/user/add", [
            `=name=${username}`,
            `=password=${password}`,
            `=profile=${profile}`,
          ]);
          mikrotikUserCreated = true;
          createdMikrotikUsername = username;
        }

        if (memberType == "ppoe") {
          createUsers = await clientMikrotik.write("/ppp/secret/add", [
            `=name=${username}`,
            `=password=${password}`,
            `=service=pppoe`,
            `=profile=${profile}`,
          ]);
          mikrotikUserCreated = true;
          createdMikrotikUsername = username;
        }

        hotspotIds = createUsers[0]?.["ret"] || null;
      } catch (error) {
        console.log(error.message);
        await clientMikrotik.close();
        await transaction.rollback();
        if (
          error.message ===
          "failure: already have user with this name for this server"
        ) {
          return res.status(400).json({
            success: false,
            message: "SequelizeValidationError",
            error: [
              {
                message: "Username sudah terdaftar di router anda",
                path: "username",
              },
            ],
          });
        } else {
          return res.json({
            success: false,
            message: error.toString(),
          });
        }
      }
    }

    let dataCreateMember = {
      customerCode: Math.floor(Math.random() * 9000000000) + 1000000000,
      vendorId: getVendor.id,
      hotspotId: hotspotIds || null,
      username: username,
      verifiedAt: new Date(),
      password: password,
      profile: profile,
      price: price,
      vendorOdpId: !vendorOdpId ? null : vendorOdpId,
      odpPort: !vendorOdpId ? null : odpPort,
      vendorPackageId: memberType == "static" ? null : vendorPackageId,
      whatsappNo: formatToDigits(whatsappNo || null),
      isolir: false,
      useRadius: useRadiusBool,
      memberType: memberType,
      autoSuspend: autoSuspendBool,
      address: address,
      billingDate: billingDate,
      billingTime: billingTime,
      vendorRegionId: vendorRegionId,
      nik: nik,
      latitude: latitude,
      longitude: longitude,
      taxable: taxableBool,
      inclusiveTax: inclusiveTaxBool,
      taxMasterId: taxMasterId ? Number(taxMasterId) : null,
      billingType: billingType || "fixed",
      dueDateInterval: dueDateInterval || 5,
      isolirInterval: isolirInterval || 3,
      createInvoice: createInvoiceBool,
      discountMasterId: discountMasterId ? Number(discountMasterId) : null,
      discountStartDate: discountStartDate || null,
      registeredDate: formatToDate(registeredDate),
      installationDate: formatToDate(installationDate),
      customerType: customerType || "personal",
      salesId: salesId || null,
      remotePort: remotePort || "80",
      installationFee: installationFee || 0,
      coaAccountId: coaAccountId || null,
      memberId: memberId || null,
    };

    if (imageHomeFile) {
      const uploads = await uploadToGallery(
        imageHomeFile.tempFilePath,
        imageHomeFile.name,
      );
      if (uploads.success) {
        dataCreateMember["imageHome"] = uploads.url;
      }
    } else if (req.body.imageHome && typeof req.body.imageHome === 'string' && req.body.imageHome.startsWith('http')) {
      // Foto rumah dari konversi task → URL sudah ada, pakai langsung
      dataCreateMember["imageHome"] = req.body.imageHome;
    }

    if (memberType == "static" && !vendorOdpId) {
      dataCreateMember["vendorOdpId"] = null;
    }

    if (memberType == "static") {
      dataCreateMember["hotspotId"] = null;
    }

    // return res.json(dataCreateMember)
    const createMembers = await Member.create(dataCreateMember, {
      transaction,
    });

    for (let i = 0; i < documentList.length; i++) {
      const element = documentList[i];
      if (element) {
        const uploadFiles = await uploadToGallery(
          element.tempFilePath,
          element.name,
        );
        if (uploadFiles.success) {
          await MemberAttachment.create(
            {
              memberId: createMembers.id,
              imagePath: uploadFiles.url,
              fileName: element.name,
              fileSize: documentListData[i].fileSize,
              previewDocumentType: documentListData[i].previewDocumentType,
            },
            { transaction },
          );
        }
      }
    }

    // Proses dokumen berbasis URL (dari konversi task → file sudah ada di server)
    for (let i = 0; i < documentListData.length; i++) {
      const docMeta = documentListData[i];
      // Hanya proses jika ada URL tapi tidak ada file upload yang sesuai
      if (docMeta && docMeta.image && typeof docMeta.image === 'string' && docMeta.image.startsWith('http') && !documentList[i]) {
        await MemberAttachment.create(
          {
            memberId: createMembers.id,
            imagePath: docMeta.image,
            fileName: docMeta.fileName || 'document',
            fileSize: docMeta.fileSize || '0',
            previewDocumentType: docMeta.previewDocumentType || 'image',
          },
          { transaction },
        );
      }
    }

    const cekRekening = await RekeningVendor.findOne({
      where: {
        userId: req.userId,
      },
    });

    let adminFee = 0;
    if (cekRekening && cekRekening?.["vendorPaymentType"] != "default") {
      adminFee = cekRekening.customerAdminFee;
    }

    if (useRadius == "true") {
      await AccountList.create(
        {
          username: username,
          password: password,
          profile: profile,
          accountType: "customer",
          memberId: createMembers.id,
          vendorId: getVendor.id,
        },
        { transaction },
      );
    }

    if (createInvoiceBool) {
      const invoiceMonth = (() => {
        const now = DateTime.now().setZone("Asia/Jakarta");
        const bDate = Number(billingDate || 1);
        // Jika tanggal billing lebih kecil dari hari ini, tagihan ini untuk bulan depan
        if (bDate < now.day) {
          return now.plus({ month: 1 }).toFormat("yyyy-MM");
        }
        return now.toFormat("yyyy-MM");
      })();

      const basePrice = parseFloat(price) || 0;

      // Hitung diskon konsisten dengan flow invoice lain
      const discountCalc = await calculateInvoiceDiscount(createMembers, basePrice, invoiceMonth);

      const createPayment = await HistoryPayment.create(
        {
          invoiceId: await generateInvoiceIDCustomer(),
          paymentId: null,
          paymentMethod: null,
          title: `Tagihan bulan ${DateTime.now()
            .setZone("Asia/Jakarta")
            .toLocaleString({ month: "long", year: "numeric" })}`,
          name: name,
          paymentType: "payment_subscription",
          amount: basePrice,
          totalAmount: basePrice,
          adminFee: adminFee,
          description: "Tagihan Internet " + name,
          status: "PENDING",
          monthYear: invoiceMonth,
          memberId: createMembers.id,
          vendorId: getVendor.id,
          discountMasterId: discountCalc.discount?.id ?? null,
        },
        { transaction },
      );

      let priceAfterDiscount = basePrice - discountCalc.discountAmount;
      if (priceAfterDiscount < 0) priceAfterDiscount = 0;

      let totalAmount = priceAfterDiscount + (parseFloat(installationFee) || 0);
      let taxAmount = 0;
      let historyDetail = [];
      if (discountCalc.detail) historyDetail.push(discountCalc.detail);

      if (parseFloat(installationFee) > 0) {
        historyDetail.push({
          title: "Biaya Pasang / Aktivasi",
          amount: parseFloat(installationFee),
          description: "Biaya pemasangan awal",
          inclusiveTax: false,
          historyPaymentId: createPayment.id,
          showInvoice: true,
        });
      }

      if (taxable == "true") {
        const getTax = await TaxMasters.findByPk(Number(taxMasterId));
        if (getTax) {
          const taxRate = getTax.percentage / 100;
          if (inclusiveTax === true || inclusiveTax === "true") {
            const dpp = +(priceAfterDiscount / (1 + taxRate)).toFixed(2);
            taxAmount = +(priceAfterDiscount - dpp).toFixed(2);
          } else {
            taxAmount = +(priceAfterDiscount * taxRate).toFixed(2);
            totalAmount = +(totalAmount + taxAmount).toFixed(2);
          }

          historyDetail.push({
            title:
              inclusiveTax == "true"
                ? `Termasuk PPN (${parseFloat(getTax.percentage)}%)`
                : `PPN (${parseFloat(getTax.percentage)}%)`,
            amount: taxAmount,
            description: getTax.description,
            inclusiveTax: inclusiveTax == "true",
            historyPaymentId: createPayment.id,
            showInvoice: true,
          });

          if (getTax.isBhpUso) {
            const taxBhp = priceAfterDiscount * (getTax.bhpPercentage / 100);
            historyDetail.push({
              title: "Utang BHP",
              amount: taxBhp,
              description: getTax.description,
              inclusiveTax: false,
              historyPaymentId: createPayment.id,
              showInvoice: getTax.showBhpUso,
            });

            const taxUso = priceAfterDiscount * (getTax.usoPercentage / 100);
            historyDetail.push({
              title: "Utang USO",
              amount: taxUso,
              description: getTax.description,
              inclusiveTax: false,
              historyPaymentId: createPayment.id,
              showInvoice: getTax.showBhpUso,
            });
          }
        }
      }

      await HistoryPayment.update(
        {
          totalAmount,
          discountMasterId: discountCalc.discount?.id ?? null,
        },
        {
          where: {
            id: createPayment.id,
          },
          transaction,
        },
      );

      if (historyDetail.length > 0) {
        await HistoryPaymentDetail.bulkCreate(historyDetail, { transaction });
      }
    }

    // Update ODP port count for both ppoe and static memberType
    if (
      (memberType == "ppoe" || memberType == "static") &&
      vendorOdpId &&
      ODP
    ) {
      const getOdp = await VendorOdp.findByPk(Number(vendorOdpId));
      if (getOdp) {
        const getCountMember = await Member.count({
          where: {
            vendorOdpId: Number(vendorOdpId),
          },
          transaction,
        });
        let avail = getOdp.totalPort - getCountMember;
        await VendorOdp.update(
          {
            portUsed: getCountMember,
            portAvailable: avail,
          },
          {
            where: {
              id: getOdp.id,
            },
            transaction,
          },
        );
      }
    }

    const createUser = await Users.create(dataCreate, { transaction });
    const accessToken = jwt.sign(
      {
        userId: createUser.id,
        name: createUser.name,
        email: createUser.email,
        role: "member",
        vendorId: getVendor.id,
        memberId: createMembers.id,
      },
      process.env.ACCESS_TOKEN_SECRET,
    );

    await Users.update(
      {
        accessToken: accessToken,
      },
      {
        where: {
          id: createUser.id,
        },
        transaction,
      },
    );

    await Member.update(
      {
        userId: createUser.id,
      },
      {
        where: {
          id: createMembers.id,
        },
        transaction,
      },
    );

    // -----------------------------------------------------------------
    // INVENTORY & JOURNAL INTEGRATION
    // -----------------------------------------------------------------
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
      transaction,
    });
    if (company) {
      // 1. Handle Device Deployment
      if (inventoryStockId) {
        const stock = await InventoryStock.findByPk(inventoryStockId, {
          include: [{ model: InventoryItem }],
          transaction,
        });
        const dataStock = stock ? stock.get({ plain: true }) : null;
        if (dataStock && dataStock.status === "ready") {
          const totalValue = parseFloat(dataStock.buyPrice || 0) * 1;

          // Update stock status
          await stock.update(
            {
              status: "deployed",
              memberId: createMembers.id,
            },
            { transaction },
          );

          // Find HPP Account (5-1000) and Inventory Account
          const hppAccount = await ChartOfAccount.findOne({
            where: { accountNo: "5-1000" },
            transaction,
          });
          const invAccountId = dataStock.inventory_item?.coaId;
          let journalVoucherId = null;
          if (hppAccount && invAccountId && totalValue > 0) {
            const journalNumber = `JV-${generateJournalNumber()}`;
            const journal = await JournalVoucher.create(
              {
                number: journalNumber,
                totalDebit: totalValue,
                totalCredit: totalValue,
                referenceTable: "inventory_mutations",
                usedFor: "out",
                transactionType: "JV",
                transactionTypeName: "Journal Voucher",
                description: `Pemasangan Alat: ${dataStock.inventory_item?.name} - Pelanggan: ${name}`,
                transDate: DateTime.now()
                  .setZone(company.timeZone)
                  .toFormat("yyyy-MM-dd"),
                vendorId: getVendor.id,
                userId: req.userId,
              },
              { transaction },
            );

            journalVoucherId = journal.id;

            // Debit: HPP
            await JournalVoucherDetail.create(
              {
                journalVoucherId: journal.id,
                chartOfAccountId: hppAccount.id,
                amountType: "DEBIT",
                debit: totalValue,
                credit: 0,
                description: `Beban HPP: ${dataStock.inventory_item?.name}`,
              },
              { transaction },
            );

            // Credit: Inventory
            await JournalVoucherDetail.create(
              {
                journalVoucherId: journal.id,
                chartOfAccountId: invAccountId,
                amountType: "CREDIT",
                debit: 0,
                credit: totalValue,
                description: `Pengurangan Stok: ${dataStock.inventory_item?.name}`,
              },
              { transaction },
            );
          }

          // Record mutation log
          await InventoryMutation.create(
            {
              companyId: company.id,
              itemId: dataStock.itemId,
              stockId: dataStock.id,
              type: "deploy",
              description: `Pemasangan ke pelanggan: ${name} (${createMembers.customerCode})`,
              quantity: 1,
              totalCost: totalValue,
              journalVoucherId,
            },
            { transaction },
          );
        }
      }

      // 2. Handle Installation Fee (Income)
      if (parseFloat(installationFee) > 0 && coaAccountId) {
        // Find Installation Income Account (usually starts with 4-)
        // We'll search for "Pendapatan Pasang" or "Aktivasi" or fallback to 4-1000
        let incomeAccount = await ChartOfAccount.findOne({
          where: {
            accountNo: "4-1010",
          },
          transaction,
        });

        if (incomeAccount) {
          const totalFee = parseFloat(installationFee);
          const journalNumber = `CR-${generateJournalNumber()}`; // Cash Receipt
          const journal = await JournalVoucher.create(
            {
              number: journalNumber,
              totalDebit: totalFee,
              totalCredit: totalFee,
              referenceTable: "member",
              usedFor: "in",
              transactionType: "CR",
              transactionTypeName: "Cash Receipt",
              description: `Biaya Pasang Pelanggan: ${name}`,
              transDate: DateTime.now()
                .setZone("Asia/Jakarta")
                .toFormat("yyyy-MM-dd"),
              vendorId: getVendor.id,
              userId: req.userId,
            },
            { transaction },
          );

          // Debit: Selected Cash/Bank Account
          await JournalVoucherDetail.create(
            {
              journalVoucherId: journal.id,
              chartOfAccountId: coaAccountId,
              amountType: "DEBIT",
              debit: totalFee,
              credit: 0,
              description: `Terima Biaya Pasang: ${name}`,
            },
            { transaction },
          );

          // Credit: Installation Income Account
          await JournalVoucherDetail.create(
            {
              journalVoucherId: journal.id,
              chartOfAccountId: incomeAccount.id,
              amountType: "CREDIT",
              debit: 0,
              credit: totalFee,
              description: `Pendapatan Pasang: ${name}`,
            },
            { transaction },
          );
        }
      }
    }

    // Commit transaction and close Mikrotik connection
    await transaction.commit();
    if (clientMikrotik) {
      await clientMikrotik.close();
    }

    return res.status(201).json({
      success: true,
      message: "Data berhasil di tambahkan",
    });
  } catch (error) {
    console.log(error);

    // Rollback transaction on error
    await transaction.rollback();

    // Rollback Mikrotik user if created
    if (mikrotikUserCreated && clientMikrotik && createdMikrotikUsername) {
      try {
        await deleteUserMikrotik({
          username: createdMikrotikUsername,
          memberType: memberType,
          mikrotikConfig: getMikrotikConfig,
        });
      } catch (rollbackError) {
        console.log("Failed to rollback Mikrotik user:", rollbackError);
        Sentry.captureException(rollbackError);
      }
    }

    // Close Mikrotik connection if open
    if (clientMikrotik) {
      try {
        await clientMikrotik.close();
      } catch (closeError) {
        console.log("Failed to close Mikrotik connection:", closeError);
      }
    }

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

export const updateMember = async (req, res) => {
  let {
    name,
    email,
    username,
    password,
    profile,
    whatsappNo,
    price,
    vendorPackageId,
    isNewUser,
    moveAccount,
    vendorOdpId,
    useRadius,
    memberType,
    address,
    billingDate,
    billingTime,
    mikrotikSelect,
    vendorRegionId = null,
    nik,
    latitude,
    customerCode,
    autoSuspend,
    longitude,
    taxable,
    inclusiveTax,
    taxMasterId,
    billingType,
    dueDateInterval,
    isolirInterval,
    salesId,
    accountPassword,
    discountMasterId,
    discountStartDate,
    registeredDate,
    installationDate,
    customerType,
    remotePort,
    hotspotId,
    inventoryStockId,
    coaAccountId,
    inventoryItemId,
    createInvoice,
    installationFee,
    odpPort,
    memberId,
    uniqueCodes,
  } = req.body;

  // Normalize booleans
  const toBool = (val) => val === true || val === "true";
  const isNewUserBool = toBool(isNewUser);
  const useRadiusBool = toBool(useRadius);
  const taxableBool = toBool(taxable);
  const inclusiveTaxBool = toBool(inclusiveTax);
  const autoSuspendBool = toBool(autoSuspend);
  const moveAccountBool = toBool(moveAccount);
  const createInvoiceBool = createInvoice === undefined ? true : toBool(createInvoice);

  const transaction = await db.transaction();
  let clientMikrotik = null;
  let isUpdate = false;
  let validateData = [];

  try {
    const getMikrotikConfig = await VendorMikrotik.findOne({
      where: {
        id: mikrotikSelect,
      },
      transaction,
    });

    if (!getMikrotikConfig) {
      await transaction.rollback();
      return res.json({
        success: false,
        message: "Konfigurasi router belum di tambahkan",
      });
    }

    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: mikrotikSelect,
      },
      transaction,
    });

    const salt = await bcrypt.genSalt();
    const id = req.params.id;

    await Member.build({ username, password }).validate();
    const dataDetail = await Member.findOne({
      where: {
        id: id,
      },
      raw: true,
      nest: true,
      transaction,
    });

    if (!dataDetail) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: "Pelanggan tidak ditemukan",
      });
    }

    const getUser = await Users.findOne({
      where: {
        email: email,
        id: {
          [Op.not]: dataDetail.userId,
        },
      },
      transaction,
    });

    if (taxableBool && !taxMasterId) {
      await transaction.rollback();
      return res.json({
        success: false,
        message: "Tipe Pajak wajib di isi",
      });
    }

    if (vendorOdpId) {
      const ODP = await VendorOdp.findByPk(vendorOdpId, { transaction });
      if (ODP) {
        if (odpPort) {
          if (odpPort < 1 || odpPort > ODP.totalPort) {
            validateData.push({
              message: `Nomor port harus antara 1 sampai ${ODP.totalPort}`,
              path: "odpPort",
            });
          }

          const existingPortMember = await Member.findOne({
            where: {
              vendorOdpId: vendorOdpId,
              odpPort: odpPort,
              id: { [Op.not]: dataDetail.id },
            },
            include: [
              {
                model: Users,
              },
            ],
            transaction: transaction,
          });

          if (existingPortMember) {
            validateData.push({
              message: `Port ${odpPort} sudah digunakan oleh ${existingPortMember?.user.name}`,
              path: "odpPort",
            });
          }
        }
      }
    }

    if (uniqueCodes) {
      const companyInfo = await CompanyInformation.findOne({
        where: { userId: req.userId },
        attributes: ["id"],
        transaction,
      });

      const vendors = await Vendor.findAll({
        where: { companyInformationId: companyInfo?.id },
        attributes: ["id"],
        raw: true,
        transaction,
      });

      const vendorIds = vendors.map((v) => v.id);

      const existingUniqueCodes = await Member.findOne({
        where: {
          vendorId: { [Op.in]: vendorIds },
          uniqueCodes: uniqueCodes.toString(),
          id: { [Op.not]: Number(id) },
        },
        transaction,
      });

      if (existingUniqueCodes) {
        validateData.push({
          message: `Kode unik ${uniqueCodes} sudah digunakan oleh pelanggan lain`,
          path: "uniqueCodes",
        });
      }
    }

    if (validateData.length > 0) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    if (getUser) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: [
          {
            path: "email",
            message: "Email ini sudah terdaftar di akun lain",
          },
        ],
      });
    }

    if (!whatsappNo) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: [
          {
            path: "whatsappNo",
            message: "Nomor Telepon wajib di isi",
          },
        ],
      });
    }

    let hotspotIds = hotspotId;
    clientMikrotik = new RouterOSAPI({
      host: decryptData(getMikrotikConfig.host),
      port: decryptData(getMikrotikConfig.port),
      user: decryptData(getMikrotikConfig.username),
      password: decryptData(getMikrotikConfig.password),
      logging: true,
    });

    if (memberType === "hotspot") {
      if (!isNewUserBool && !moveAccountBool && !useRadiusBool) {
        isUpdate = true;
        await clientMikrotik.connect();
        const getUserLast = await clientMikrotik.write(
          "/ip/hotspot/user/print",
          [`?name=${dataDetail.username}`],
        );
        if (getUserLast.length > 0) {
          await clientMikrotik.write("/ip/hotspot/user/set", [
            `=numbers=${getUserLast[0][".id"]}`,
            `=name=${username}`,
            `=password=${password}`,
            `=profile=${profile}`,
          ]);
          hotspotIds = getUserLast[0][".id"];
        }
      }

      if (isNewUserBool && !useRadiusBool) {
        isUpdate = true;
        await clientMikrotik.connect();
        let createUsers = await clientMikrotik.write("/ip/hotspot/user/add", [
          `=name=${username}`,
          `=password=${password}`,
          `=profile=${profile}`,
        ]);
        hotspotIds = createUsers[0]?.["ret"];
      }
    }

    if (memberType === "ppoe") {
      if (
        !isNewUserBool &&
        !moveAccountBool &&
        !useRadiusBool &&
        (dataDetail.username != username ||
          dataDetail.password != password ||
          dataDetail.profile != profile)
      ) {
        isUpdate = true;
        await clientMikrotik.connect();

        const getUserLast = await clientMikrotik.write("/ppp/secret/print", [
          `?name=${dataDetail.username}`,
        ]);
        if (getUserLast.length > 0) {
          await clientMikrotik.write("/ppp/secret/set", [
            `=numbers=${getUserLast[0][".id"]}`,
            `=name=${username}`,
            `=password=${password}`,
            `=profile=${profile}`,
          ]);
        }
      }

      if (isNewUserBool && !useRadiusBool) {
        isUpdate = true;
        await clientMikrotik.connect();
        let createUsers = await clientMikrotik.write("/ppp/secret/add", [
          `=name=${username}`,
          `=password=${password}`,
          `=profile=${profile}`,
        ]);
        hotspotIds = createUsers[0]?.["ret"];
      }
    }

    if (memberType == "static") {
      hotspotIds = null;
      profile = null;
    }

    const files = req.files || {};
    const { imageHomeFile, ...docs } = files;
    const documentListData = parseDocumentList(req.body);
    const documentList = Object.keys(docs)
      .filter((key) => key.startsWith("documentList"))
      .map((key) => docs[key]);

    let dataUpdated = {
      username: username,
      password: password,
      profile: profile,
      price: price,
      vendorOdpId: !vendorOdpId ? null : vendorOdpId,
      odpPort: !vendorOdpId ? null : odpPort,
      vendorPackageId: vendorPackageId,
      whatsappNo: whatsappNo ?? null,
      hotspotId: hotspotIds,
      memberType: memberType,
      useRadius: useRadiusBool,
      address: address,
      billingDate: billingDate,
      autoSuspend: autoSuspendBool,
      billingTime: billingTime,
      vendorId: getVendor.id,
      vendorRegionId: vendorRegionId,
      nik: nik,
      latitude: latitude,
      longitude: longitude,
      taxable: taxableBool,
      inclusiveTax: inclusiveTaxBool,
      taxMasterId: taxMasterId ? Number(taxMasterId) : null,
      billingType: billingType,
      dueDateInterval: dueDateInterval,
      isolirInterval: isolirInterval || 3,
      createInvoice: createInvoiceBool,
      discountMasterId: discountMasterId ? Number(discountMasterId) : null,
      discountStartDate: discountStartDate || null,
      registeredDate: formatToDate(registeredDate),
      installationDate: formatToDate(installationDate),
      customerType: customerType || "personal",
      salesId: salesId || null,
      remotePort: remotePort || "80",
      installationFee: installationFee || 0,
      coaAccountId: coaAccountId || null,
      memberId: memberId || null,
      uniqueCodes: uniqueCodes ? uniqueCodes.toString() : null,
    };

    if (customerCode) {
      dataUpdated["customerCode"] = customerCode
        ?.toString()
        .replace(/[^a-zA-Z0-9-]/g, "");
    }

    if (imageHomeFile) {
      if (dataDetail.imageHome) {
        await deleteFromGallery(dataDetail.imageHome);
      }
      const uploads = await uploadToGallery(
        imageHomeFile.tempFilePath,
        imageHomeFile.name,
        imageHomeFile.mimetype,
      );
      if (uploads.success) {
        dataUpdated["imageHome"] = uploads.url;
      }
    }

    await Member.update(dataUpdated, {
      where: {
        id: Number(id),
      },
      transaction,
    });

    // -----------------------------------------------------------------
    // INVENTORY & JOURNAL INTEGRATION (UPDATE)
    // -----------------------------------------------------------------
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id", "timeZone"],
      transaction,
    });

    if (company) {
      // 1. Handle Device Deployment (If stock changed)
      const currentStock = await InventoryStock.findOne({
        where: { memberId: Number(id) },
        transaction,
      });

      const newStockId = inventoryStockId ? Number(inventoryStockId) : null;

      if (newStockId && (!currentStock || currentStock.id !== newStockId)) {
        // CASE: Equipment replaced or new one added
        if (currentStock) {
          await currentStock.update(
            { status: "ready", memberId: null },
            { transaction },
          );
        }

        const newStock = await InventoryStock.findByPk(newStockId, {
          include: [{ model: InventoryItem }],
          transaction,
        });

        if (newStock && newStock.status === "ready") {
          const totalValue = parseFloat(newStock.buyPrice || 0) * 1;
          await newStock.update(
            { status: "deployed", memberId: Number(id) },
            { transaction },
          );

          // Find HPP Account (5-1000) and Inventory Account
          const hppAccount = await ChartOfAccount.findOne({
            where: { accountNo: "5-1000" },
            transaction,
          });
          const invAccountId = newStock.inventory_item?.coaId;
          let journalVoucherId = null;

          if (hppAccount && invAccountId && totalValue > 0) {
            const journalNumber = `JV-${generateJournalNumber()}`;
            const journal = await JournalVoucher.create(
              {
                number: journalNumber,
                totalDebit: totalValue,
                totalCredit: totalValue,
                referenceTable: "inventory_mutations",
                usedFor: "out",
                transactionType: "JV",
                transactionTypeName: "Journal Voucher",
                description: `Penggantian Alat: ${newStock.inventory_item?.name} - Pelanggan: ${name}`,
                transDate: DateTime.now()
                  .setZone(company.timeZone)
                  .toFormat("yyyy-MM-dd"),
                vendorId: getVendor.id,
                userId: req.userId,
              },
              { transaction },
            );
            journalVoucherId = journal.id;

            await JournalVoucherDetail.create(
              {
                journalVoucherId: journal.id,
                chartOfAccountId: hppAccount.id,
                amountType: "DEBIT",
                debit: totalValue,
                credit: 0,
                description: `Beban HPP: ${newStock.inventory_item?.name}`,
              },
              { transaction },
            );

            await JournalVoucherDetail.create(
              {
                journalVoucherId: journal.id,
                chartOfAccountId: invAccountId,
                amountType: "CREDIT",
                debit: 0,
                credit: totalValue,
                description: `Pengurangan Stok: ${newStock.inventory_item?.name}`,
              },
              { transaction },
            );
          }

          // Record mutation log
          await InventoryMutation.create(
            {
              companyId: company.id,
              itemId: newStock.itemId,
              stockId: newStock.id,
              type: "deploy",
              description: `Penggantian alat ke pelanggan: ${name} (${dataUpdated.customerCode || dataDetail.customerCode})`,
              quantity: 1,
              totalCost: totalValue,
              journalVoucherId,
            },
            { transaction },
          );
        }
      } else if (!newStockId && currentStock) {
        // CASE: Equipment removed
        await currentStock.update(
          { status: "ready", memberId: null },
          { transaction },
        );
      }

      // 2. Handle Installation Fee (Income) if entered during update
      if (parseFloat(installationFee) > 0 && coaAccountId) {
        // Find Installation Income Account (usually starts with 4-1000)
        const incomeAccount =
          (await ChartOfAccount.findOne({
            where: {
              accountNo: { [Op.like]: "4-%" },
              accountName: { [Op.like]: "%Pendapatan Pasang%" },
            },
            transaction,
          })) ||
          (await ChartOfAccount.findOne({
            where: { accountNo: "4-1000" },
            transaction,
          }));

        if (incomeAccount) {
          const totalFee = parseFloat(installationFee);
          const journalNumber = `JV-FEE-${generateJournalNumber()}`;
          const journal = await JournalVoucher.create(
            {
              number: journalNumber,
              totalDebit: totalFee,
              totalCredit: totalFee,
              referenceTable: "member",
              usedFor: "in",
              transactionType: "JV",
              transactionTypeName: "Journal Voucher",
              description: `Biaya Pasang/Update: ${name}`,
              transDate: DateTime.now()
                .setZone(company.timeZone)
                .toFormat("yyyy-MM-dd"),
              vendorId: getVendor.id,
              userId: req.userId,
            },
            { transaction },
          );

          // Debit: Bank/Cash Account
          await JournalVoucherDetail.create(
            {
              journalVoucherId: journal.id,
              chartOfAccountId: Number(coaAccountId),
              amountType: "DEBIT",
              debit: totalFee,
              credit: 0,
              description: `Penerimaan Biaya Pasang: ${name}`,
            },
            { transaction },
          );

          // Credit: Installation Income
          await JournalVoucherDetail.create(
            {
              journalVoucherId: journal.id,
              chartOfAccountId: incomeAccount.id,
              amountType: "CREDIT",
              debit: 0,
              credit: totalFee,
              description: `Pendapatan Pasang: ${name}`,
            },
            { transaction },
          );
        }
      }
    }

    // Handle ODP recount logic
    const oldOdpId = dataDetail.vendorOdpId;
    const newOdpId = vendorOdpId === "" ? null : vendorOdpId;

    if (newOdpId) {
      const getOdp = await VendorOdp.findByPk(Number(newOdpId), {
        transaction,
      });

      if (!getOdp) {
        throw new Error("ODP tidak ditemukan");
      }

      if (getOdp.type !== "odp") {
        throw new Error("Pelanggan hanya dapat dihubungkan ke ODP, bukan ODC");
      }

      if (oldOdpId != newOdpId && getOdp.portUsed >= getOdp.totalPort) {
        throw new Error("Port ODP baru sudah penuh");
      }

      const getCountMember = await Member.count({
        where: { vendorOdpId: Number(newOdpId) },
        transaction,
      });
      await VendorOdp.update(
        {
          portUsed: getCountMember,
          portAvailable: getOdp.totalPort - getCountMember,
        },
        {
          where: { id: getOdp.id },
          transaction,
        },
      );
    }

    if (oldOdpId && oldOdpId != newOdpId) {
      const getOldOdp = await VendorOdp.findByPk(Number(oldOdpId), {
        transaction,
      });
      if (getOldOdp) {
        const getCountOld = await Member.count({
          where: { vendorOdpId: Number(oldOdpId) },
          transaction,
        });
        await VendorOdp.update(
          {
            portUsed: getCountOld,
            portAvailable: getOldOdp.totalPort - getCountOld,
          },
          {
            where: { id: getOldOdp.id },
            transaction,
          },
        );
      }
    }

    // Taxes and History Payment updates
    let totalAmount = parseFloat(price);
    let taxAmount = 0;
    let historyDetail = [];
    if (taxableBool) {
      let harga = parseFloat(price);
      const getTax = await TaxMasters.findByPk(Number(taxMasterId), {
        transaction,
      });
      if (getTax) {
        const taxRate = getTax.percentage / 100;
        if (inclusiveTaxBool) {
          const dpp = +(harga / (1 + taxRate)).toFixed(2);
          taxAmount = +(harga - dpp).toFixed(2);
          totalAmount = harga;
        } else {
          taxAmount = +(harga * taxRate).toFixed(2);
          totalAmount = +(harga + taxAmount).toFixed(2);
        }

        historyDetail.push({
          title: inclusiveTaxBool
            ? `Termasuk PPN (${parseFloat(getTax.percentage)}%)`
            : `PPN (${parseFloat(getTax.percentage)}%)`,
          amount: taxAmount,
          description: getTax.description,
          inclusiveTax: inclusiveTaxBool,
          showInvoice: true,
        });

        if (getTax.isBhpUso) {
          const taxBhp = harga * (getTax.bhpPercentage / 100);
          historyDetail.push({
            title: "Utang BHP",
            amount: taxBhp,
            description: getTax.description,
            inclusiveTax: false,
            showInvoice: getTax.showBhpUso,
          });

          const taxUso = harga * (getTax.usoPercentage / 100);
          historyDetail.push({
            title: "Utang USO",
            amount: taxUso,
            description: getTax.description,
            inclusiveTax: false,
            showInvoice: getTax.showBhpUso,
          });
        }
      }
    }

    // Update member attachments
    const getAttach = await MemberAttachment.findAll({
      where: { memberId: Number(id) },
      transaction,
    });

    for (const item of getAttach) {
      let findItem = documentListData.find((val) => val.id == item.id);
      if (!findItem) {
        await deleteFromGallery(item.imagePath);

        await MemberAttachment.destroy({
          where: { id: item.id },
          transaction,
        });
      }
    }

    for (let i = 0; i < documentList.length; i++) {
      const element = documentList[i];
      if (element) {
        const uploadFiles = await uploadToGallery(
          element.tempFilePath,
          element.name,
          element.mimetype,
        );
        if (uploadFiles.success) {
          await MemberAttachment.create(
            {
              memberId: Number(id),
              imagePath: uploadFiles.url,
              fileName: element.name,
              fileSize: documentListData[i].fileSize,
              previewDocumentType: element.mimetype.split("/")[1],
            },
            { transaction },
          );
        }
      }
    }

    if (useRadiusBool) {
      const getsR = await AccountList.findOne({
        where: { memberId: Number(id) },
        transaction,
      });
      if (getsR) {
        await AccountList.update(
          {
            username: username,
            password: password,
            profile: profile,
            accountType: "customer",
            vendorId: getVendor.id,
          },
          { where: { id: getsR.id }, transaction },
        );
      } else {
        await AccountList.create(
          {
            username: username,
            password: password,
            profile: profile,
            memberId: Number(id),
            accountType: "customer",
            vendorId: getVendor.id,
          },
          { transaction },
        );
      }
    }

    await HistoryPayment.update(
      { name: name },
      { where: { memberId: Number(id) }, transaction },
    );

    const getHistorys = await HistoryPayment.findAll({
      where: {
        status: "PENDING",
        memberId: Number(id),
      },
      transaction,
    });

    await HistoryPaymentDetail.destroy({
      where: {
        historyPaymentId: { [Op.in]: getHistorys.map((item) => item.id) },
      },
      transaction,
    });

    if (historyDetail.length > 0) {
      for (let i = 0; i < getHistorys.length; i++) {
        let bodyDetail = historyDetail.map((item) => {
          return { ...item, ...{ historyPaymentId: getHistorys[i].id } };
        });
        await HistoryPaymentDetail.bulkCreate(bodyDetail, { transaction });
      }
    }

    await HistoryPayment.update(
      {
        amount: price,
        totalAmount: totalAmount,
      },
      {
        where: {
          status: "PENDING",
          memberId: Number(id),
        },
        transaction,
      },
    );

    await Users.update(
      {
        name: name,
        email: email,
        password: accountPassword
          ? await bcrypt.hash(accountPassword, salt)
          : undefined,
      },
      {
        where: { id: Number(dataDetail.userId) },
        transaction,
      },
    );

    await transaction.commit();
    if (clientMikrotik && isUpdate) await clientMikrotik.close();

    return res.json({
      success: true,
      message: "Pelanggan berhasil di perbarui",
    });
  } catch (error) {
    if (transaction) await transaction.rollback();
    if (clientMikrotik && isUpdate) await clientMikrotik.close();
    console.error(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return { message: item.message, path: item.path };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: error["name"] ?? "Validation error",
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

function parseDocumentList(body) {
  const documentList = [];

  Object.keys(body).forEach((key) => {
    const match = key.match(/^documentList\[(\d+)\]\[(.+)\]$/);
    if (match) {
      const index = parseInt(match[1], 10);
      const field = match[2];

      if (!documentList[index]) {
        documentList[index] = {};
      }
      documentList[index][field] = body[key];
    }
  });

  return documentList;
}

export const disabledMember = async (req, res) => {
  try {
    const { isDisabled } = req.body;
    // return res.json(isDisabled)
    const getMember = await Member.findByPk(Number(req.params.id), {
      include: {
        model: Vendor,
        attributes: ["vendorMikrotikId"],
      },
    });
    // return res.json(getMember)
    if (getMember) {
      const getMikrotikConfig = await VendorMikrotik.findOne({
        where: {
          id: getMember.vendor.vendorMikrotikId,
        },
        raw: true,
        nest: true,
      });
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
        connectionType: getMember?.["memberType"],
        redirectUrl: "203.194.112.96",
        isolir: false,
        isDisabled: isDisabled,
      });

      const updateMember = await Member.update(
        {
          status: isDisabled ? 0 : 1,
        },
        {
          where: {
            id: getMember.id,
          },
        },
      );
      console.log(updateMember, "hasil update");
      await clientMikrotik.close();
      return res.json({
        success: true,
        message: "Pelanggan berhasil di ubah",
      });
    } else {
      return res.json({
        success: false,
        message: "Pelanggan tidak ditemukan",
      });
    }
  } catch (error) {
    console.log(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const deleteMember = async (req, res) => {
  try {
    const id = req.params.id;
    const getMember = await Member.findOne({
      where: {
        id: Number(id),
      },
    });

    const vendor = await Vendor.findByPk(getMember.vendorId);
    const getMikrotik = await VendorMikrotik.findByPk(vendor.vendorMikrotikId);
    const isDeleteUsername = req.query?.["isDeleteUsername"] == "true";

    if (isDeleteUsername) {
      const clientMikrotik = new RouterOSAPI({
        host: decryptData(getMikrotik.host),
        port: decryptData(getMikrotik.port),
        user: decryptData(getMikrotik.username),
        password: decryptData(getMikrotik.password),
        logging: true,
      });
      await clientMikrotik.connect();
      await deleteUserMikrotik({
        getMember,
        clientMikrotik,
      });
      await clientMikrotik.close();
    }

    if (getMember && getMember?.["vendorOdpId"]) {
      const odpId = getMember.vendorOdpId;
      const getVendorOdp = await VendorOdp.findByPk(odpId);

      if (getVendorOdp) {
        // Perform actual recount after deletion would happen (or just recount now and subtract 1)
        // Better to recount AFTER the member is actually destroyed or specifically exclude this member
        const getCountMember = await Member.count({
          where: {
            vendorOdpId: odpId,
            id: { [Op.not]: getMember.id }, // Exclude the member we are currently deleting
          },
        });

        await VendorOdp.update(
          {
            portUsed: getCountMember,
            portAvailable: getVendorOdp.totalPort - getCountMember,
          },
          {
            where: {
              id: getVendorOdp.id,
            },
          },
        );
      }
    }

    if (getMember) {
      // 1. Release Inventory Stock
      await InventoryStock.update(
        {
          status: "ready",
          memberId: null,
        },
        {
          where: {
            memberId: getMember.id,
          },
        },
      );

      // 2. Delete Linked Journals (Installation Fee)
      await JournalVoucher.destroy({
        where: {
          referenceTable: "member", // Matches the 'member' set in createMember
          referenceId: getMember.id,
        },
      });

      await HistoryPayment.destroy({
        where: {
          memberId: getMember.id,
          status: "PENDING",
        },
      });

      const getHistory = await HistoryPayment.findAll({
        where: {
          memberId: getMember.id,
        },
      });

      await HistoryPayment.update(
        {
          memberId: null,
          vendorId: getMember.vendorId,
        },
        {
          where: {
            id: {
              [Op.in]: getHistory.map((item) => item.id),
            },
          },
        },
      );

      setTimeout(async () => {
        await Member.destroy({
          where: {
            id: getMember.id,
          },
        });
      }, 500);
    }

    if (getMember.userId) {
      await Users.destroy({
        where: {
          id: getMember.userId,
        },
      });
    }

    return res.json({
      success: true,
      message: "Pelanggan berhasil di hapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString().includes("RosException")
        ? "Mikrotik tidak terhubung"
        : error.toString(),
    });
  }
};

export const bulkUpdateMember = async (req, res) => {
  let { ids, data } = req.body;
  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return res.json({ success: false, message: 'Tidak ada pelanggan yang dipilih' });
  }
  ids = [...new Set(ids.filter(id => id != null))];
  if (ids.length === 0) {
    return res.json({ success: false, message: 'Tidak ada pelanggan yang dipilih' });
  }
  try {
    const vendor = await Vendor.findOne({ where: { userId: req.userId } });
    if (!vendor) return res.json({ success: false, message: 'Vendor tidak ditemukan' });

    // Cari semua member berdasarkan ID (tanpa filter vendorId karena user sudah confirm update ID yang dipilih)
    const validMembers = await Member.count({
      where: { id: { [Op.in]: ids } }
    });

    const skippedCount = ids.length - validMembers;
    const validIds = await Member.findAll({
      where: { id: { [Op.in]: ids } },
      attributes: ['id']
    });
    const foundIds = new Set(validIds.map(m => m.id));
    const invalidIds = ids.filter(id => !foundIds.has(id));

    if (validMembers === 0) {
      return res.json({ 
        success: true, 
        message: `Tidak ada pelanggan yang ditemukan untuk diupdate (${skippedCount} ID dilewati)`,
        data: { invalidIds, updatedCount: 0 }
      });
    }

    const updateData = {};
    const allowedFields = ['price', 'vendorRegionId', 'billingDate', 'dueDateInterval', 'isolirInterval'];
    for (const field of allowedFields) {
      if (data[field] !== undefined && data[field] !== null && data[field] !== '') {
        updateData[field] = data[field];
      }
    }
    if (data.autoSuspend !== undefined && data.autoSuspend !== null) {
      updateData.autoSuspend = data.autoSuspend;
    }
    if (Object.keys(updateData).length === 0) {
      return res.json({ success: false, message: 'Tidak ada data yang diubah' });
    }
    await Member.update(updateData, { where: { id: { [Op.in]: ids } } });
    const successMessage = `${validMembers} pelanggan berhasil diupdate`;
    const skippedMessage = skippedCount > 0 ? ` (${skippedCount} ID dilewati karena tidak ditemukan)` : '';
    return res.json({ 
      success: true, 
      message: successMessage + skippedMessage,
      data: { invalidIds, updatedCount: validMembers }
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.json({ success: false, message: error.toString() });
  }
};

export const bulkDeleteMember = async (req, res) => {
  let { ids } = req.body;
  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return res.json({ success: false, message: 'Tidak ada pelanggan yang dipilih' });
  }
  // Hilangkan duplikat/null agar tidak gagal validasi karena ID yang sama dikirim berulang
  ids = [...new Set(ids.filter(id => id != null))];
  if (ids.length === 0) {
    return res.json({ success: false, message: 'Tidak ada pelanggan yang dipilih' });
  }
  const transaction = await db.transaction();
  try {
    const vendor = await Vendor.findOne({ where: { userId: req.userId }, transaction });
    if (!vendor) {
      await transaction.rollback();
      return res.json({ success: false, message: 'Vendor tidak ditemukan' });
    }

    // Cari semua member berdasarkan ID (tanpa filter vendorId karena user sudah confirm hapus ID yang dipilih)
    const members = await Member.findAll({
      where: { id: { [Op.in]: ids } },
      transaction
    });

    const skippedCount = ids.length - members.length;
    const foundIds = new Set(members.map(m => m.id));
    const invalidIds = ids.filter(id => !foundIds.has(id));

    if (members.length === 0) {
      await transaction.rollback();
      return res.json({ 
        success: true, 
        message: `Tidak ada pelanggan yang ditemukan untuk dihapus (${skippedCount} ID dilewati)`,
        data: { invalidIds, deletedCount: 0 }
      });
    }

    const memberIds = members.map(m => m.id);
    const userIds = members.map(m => m.userId).filter(Boolean);

    await InventoryStock.update(
      { status: 'ready', memberId: null },
      { where: { memberId: { [Op.in]: memberIds } }, transaction }
    );

    await HistoryPayment.destroy({
      where: { memberId: { [Op.in]: memberIds }, status: 'PENDING' },
      transaction
    });

    await HistoryPayment.update(
      { memberId: null },
      { where: { memberId: { [Op.in]: memberIds } }, transaction }
    );

    await JournalVoucher.destroy({
      where: { referenceTable: 'member', referenceId: { [Op.in]: memberIds } },
      transaction
    });

    await Member.destroy({ where: { id: { [Op.in]: memberIds } }, transaction });

    if (userIds.length > 0) {
      await Users.destroy({ where: { id: { [Op.in]: userIds } }, transaction });
    }

    // Recount ODP ports
    const odpIds = [...new Set(members.filter(m => m.vendorOdpId).map(m => m.vendorOdpId))];
    for (const odpId of odpIds) {
      const count = await Member.count({ where: { vendorOdpId: odpId }, transaction });
      const odp = await VendorOdp.findByPk(odpId, { transaction });
      if (odp) {
        await VendorOdp.update(
          { portUsed: count, portAvailable: odp.totalPort - count },
          { where: { id: odpId }, transaction }
        );
      }
    }

    await transaction.commit();
    const successMessage = `${members.length} pelanggan berhasil dihapus`;
    const skippedMessage = skippedCount > 0 ? ` (${skippedCount} ID dilewati karena tidak ditemukan)` : '';
    return res.json({ 
      success: true, 
      message: successMessage + skippedMessage,
      data: { invalidIds, deletedCount: members.length }
    });
  } catch (error) {
    await transaction.rollback();
    Sentry.captureException(error);
    return res.json({ success: false, message: error.toString() });
  }
};

export const bulkSaveMember = async (req, res) => {
  let { data, memberType, mikrotikSelect } = req.body;
  try {
    const getPackages = await VendorSubscription.findOne({
      where: {
        userId: req.userId,
      },
    });
    // return res.json(data)
    const getMemberCount = await Member.count({
      include: {
        model: Vendor,
        where: {
          userId: req.userId,
        },
      },
    });

    let totalMember = data.length + getMemberCount;

    if (totalMember > 1 && totalMember > getPackages.maxCustomer) {
      return res.json({
        success: false,
        message: `Maksimal pelanggan anda adalah ${getPackages.maxCustomer}. tingkatkan paket anda untuk menambahkan data pelanggan`,
      });
    }

    const getCompany = CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
    });

    const getMember = await Member.findAll({
      where: {
        username: {
          [Op.in]: data.map((item) => item.username),
        },
      },
      include: {
        model: Vendor,
        required: true,
        where: {
          vendorMikrotikId: Number(mikrotikSelect),
        },
      },
    });

    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: mikrotikSelect,
      },
    });
    let validateEmail = await Users.findAll({
      where: {
        email: {
          [Op.in]: data.map((item) => item.email),
        },
      },
    });

    // return res.json(validateEmail)
    if (validateEmail.length > 0) {
      let validateResponse = [];
      validateEmail.forEach((item) => {
        let cari = data.findIndex((val) => val.email == item.email);
        if (cari != -1) {
          validateResponse.push({
            path: "email",
            message: `Email sudah terdaftar`,
            index: cari,
          });
        }
      });

      return res.status(400).json({
        success: false,
        message: "Validasi Gagal",
        error: validateResponse,
      });
    }
    const salt = await bcrypt.genSalt();

    const existingUsernames = new Set(
      getMember.map((member) => member.username),
    );
    data = data.filter((user) => !existingUsernames.has(user.username));

    // return res.json(data)
    for (let i = 0; i < data.length; i++) {
      let item = data[i];
      const createUser = await Users.create({
        name: item.name,
        email:
          item.email == ""
            ? generateRandomEmail(sanitizeUsername(item.username))
            : item.email,
        password: await bcrypt.hash(item.password, salt),
        verifiedAt: new Date(),
        role: "member",
      });

      let dataMember = {
        customerCode: Math.floor(Math.random() * 9000000000) + 1000000000,
        hotspotId: item.hotspotId ?? null,
        username: item.username,
        password: item.password,
        profile: item.profile,
        price: item.price,
        vendorOdpId: item.vendorOdpId == "" ? null : item.vendorOdpId,
        vendorPackageId: item.vendorPackageId,
        whatsappNo: item.whatsappNo ?? null,
        address: item.address,
        vendorId: getVendor.id,
        isolir: false,
        useRadius: false,
        memberType: memberType,
        userId: createUser.id,
        billingDate: item.billingDate || '15',
        dueDateInterval: item.dueDateInterval || 5,
        isolirInterval: item.isolirInterval || 0,
      };

      const createMembers = await Member.create(dataMember);
      // return res.json(createMembers)
      const cekRekening = await RekeningVendor.findOne({
        where: {
          userId: req.userId,
        },
      });

      let adminFee = 0;
      if (cekRekening && cekRekening?.["vendorPaymentType"] != "default") {
        adminFee = item.customerAdminFee;
      }

      await HistoryPayment.create({
        invoiceId: await generateInvoiceIDCustomer(),
        paymentId: null,
        paymentMethod: null,
        title: `Tagihan bulan ${DateTime.now()
          .setZone(getCompany.timeZone)
          .toLocaleString({ month: "long", year: "numeric" })}`,
        name: item.name,
        paymentType: "payment_subscription",
        amount: item.price,
        totalAmount: item.price,
        adminFee: adminFee,
        description: "Tagihan Internet " + item.name,
        status: "PENDING",
        vendorId: getVendor.id,
        monthYear: DateTime.now()
          .setZone(getCompany.timeZone)
          .toFormat("yyyy-MM"),
        memberId: createMembers.id,
      });

      const accessToken = jwt.sign(
        {
          userId: createUser.id,
          name: createUser.name,
          email: createUser.email,
          role: "member",
          vendorId: getVendor.id,
          memberId: createMembers.id,
        },
        process.env.ACCESS_TOKEN_SECRET,
      );
      await Users.update(
        {
          accessToken: accessToken,
        },
        {
          where: {
            id: createUser.id,
          },
        },
      );
    }

    return res.json({
      success: true,
      message: "Pelanggan berhasil di tambahkan",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

function generateRandomEmail(usernames, domain = "wiku.app") {
  const chars = "123456789";
  let username = `${usernames}_`;
  for (let i = 0; i < 5; i++) {
    username += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${username}@${domain}`;
}

export const updateIsolir = async (req, res) => {
  const memberId = req.params.id;
  const getMember = await Member.findOne({
    where: {
      id: memberId,
    },
    include: [
      {
        model: Users,
      },
      {
        model: Vendor,
        attributes: ["vendorMikrotikId"],
      },
    ],
  });

  const getMikrotikConfig = await VendorMikrotik.findOne({
    where: {
      id: getMember.vendor.vendorMikrotikId,
    },
    raw: true,
    nest: true,
  });

  if (getMikrotikConfig) {
    const { isolir } = req.body;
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
        isolir: isolir,
        isDisabled: false,
      });

      await Member.update(
        {
          isolir: isolir,
        },
        {
          where: {
            id: getMember.id,
          },
        },
      );

      return res.json({
        success: true,
        message: isolir
          ? "Pelanggan berhasil di isolir"
          : "Pelanggan berhasil di aktifkan",
      });
    } catch (error) {
      console.log(error);
      Sentry.captureException(
        error?.["response"] ? JSON.stringify(error.response.data) : error,
      );
      return res.json({
        success: false,
        data: {
          rows: [],
          count: 0,
        },
        message: error.toString(),
      });
    } finally {
      await clientMikrotik.close();
    }
  } else {
    return res.json({
      success: false,
      data: {
        rows: [],
        count: 0,
      },
      message: "Konfigurasi router belum di tambahkan",
    });
  }
};

export const remoteRouterMember = async (req, res) => {
  try {
    const memberId = req.params.id;
    const getMember = await Member.findByPk(memberId, {
      include: {
        model: Vendor,
        attributes: ["id", "vendorMikrotikId"],
      },
      attributes: ["id", "username", "remotePort"],
    });

    const getMikrotikConfig = await VendorMikrotik.findOne({
      where: {
        id: getMember.vendor.vendorMikrotikId,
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
      let getActiveConnect = await clientMikrotik.write("/ppp/active/print", [
        `?name=${getMember.username}`,
      ]);

      if (getActiveConnect.length === 0) {
        getActiveConnect = await clientMikrotik.write(
          "/ip/hotspot/active/print",
          [`?user=${getMember.username}`],
        );
      }

      if (getActiveConnect.length > 0) {
        let address = getActiveConnect[0]["address"];
        let getListNat = await ensureNatExists(
          clientMikrotik,
          getMikrotikConfig.dstPort,
          address,
          getMember.remotePort || "80",
        );
        if (getListNat) {
          await clientMikrotik.write("/ip/firewall/nat/set", [
            `=.id=${getListNat[".id"]}`,
            `=to-addresses=${address}`,
          ]);
        }
        await clientMikrotik.close();

        return res.json({
          success: true,
          message: "Nat berhasil di perbarui",
          address: address,
        });
      } else {
        await clientMikrotik.close();
        return res.json({
          success: false,
          message:
            "Pelanggan tidak sedang online (Active Connection tidak ditemukan)",
        });
      }
    } else {
      return res.json({
        success: false,
        message: "Server tidak di temukan",
      });
    }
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

export const ensureNatExists = async (
  clientMikrotik,
  dstPort,
  address,
  toPort = "80",
) => {
  try {
    const existing = await clientMikrotik.write("/ip/firewall/nat/print", [
      `?dst-port=${dstPort}`,
      "?chain=dstnat",
    ]);

    if (existing.length > 0) {
      console.log("NAT sudah ada.");
      console.log(existing);
      return existing[0];
    }

    await clientMikrotik.write("/ip/firewall/nat/add", [
      "=chain=dstnat",
      `=action=dst-nat`,
      `=protocol=tcp`,
      `=dst-port=${dstPort}`,
      `=to-addresses=${address}`,
      `=to-ports=${toPort}`,
    ]);

    const existingLast = await clientMikrotik.write("/ip/firewall/nat/print", [
      `?dst-port=${dstPort}`,
      "?chain=dstnat",
    ]);

    if (existingLast.length > 0) {
      return existingLast[0];
    } else {
      return null;
    }
  } catch (err) {
    console.error("Gagal memastikan NAT:", err);
    return err;
  }
};

/**
 * Upload Excel untuk bulk create members
 */
export const uploadExcelMember = async (req, res) => {
  try {
    const { mikrotikSelect, vendorRegionId } = req.body;
    const files = req.files || {};

    // 1. Validasi file upload
    if (!files.file) {
      return res.status(400).json({
        success: false,
        message: "File Excel wajib di-upload",
      });
    }

    const excelFile = files.file;
    // return res.json(excelFile)
    // Validasi tipe file
    const allowedMimeTypes = [
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel.sheet.macroEnabled.12",
    ];

    if (!allowedMimeTypes.includes(excelFile.mimetype)) {
      return res.status(400).json({
        success: false,
        message: "File harus berformat Excel (.xlsx atau .xls)",
      });
    }

    // Validasi ukuran file (max 5MB)
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (excelFile.size > maxSize) {
      return res.status(400).json({
        success: false,
        message: "Ukuran file maksimal 5MB",
      });
    }

    // 2. Validasi mikrotik
    if (!mikrotikSelect) {
      return res.status(400).json({
        success: false,
        message: "Server wajib dipilih",
      });
    }

    // 3. Parse Excel file
    const parseResult = parseExcelFile(excelFile);
    // return res.json(parseResult)
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        message: parseResult.message,
      });
    }

    const excelDataRaw = parseResult.data;

    // 4. Validasi header columns (menggunakan data mentah dengan label Bahasa Indonesia)
    const headerValidation = validateExcelHeaders(excelDataRaw);
    if (!headerValidation.success) {
      return res.status(400).json({
        success: false,
        message: headerValidation.message,
        missingColumns: headerValidation.missingColumns,
      });
    }

    // 5. Transform data ke key programmatic
    const excelData = transformExcelData(excelDataRaw);

    // 6. Get vendor information

    const vendor = await Vendor.findOne({
      where: {
        userId: req.userId,
        vendorMikrotikId: mikrotikSelect,
      },
    });

    if (!vendor) {
      return res.status(400).json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    // 6. Validasi semua row SEBELUM processing
    const validationResults = [];
    const existingUsernames = [];
    const existingEmails = [];

    for (let i = 0; i < excelData.length; i++) {
      const row = excelData[i];
      const rowNumber = i + 2; // +2 karena row 1 adalah header, dan Excel mulai dari 1

      // Validasi basic fields
      const validation = await validateExcelRow(row, rowNumber, {
        userId: req.userId,
        mikrotikId: mikrotikSelect,
        existingUsernames,
        existingEmails,
      });

      const rowErrors = [...validation.errors];

      // Username dari Excel (tanpa sanitasi)
      const rawUsername = row.username ? row.username.toString() : '';

      // Add to tracking arrays
      if (rawUsername) {
        existingUsernames.push(rawUsername);
      }

      // Generate atau validate email
      let email =
        row.email && row.email.toString().trim() !== "" && isValidEmail(row.email)
          ? row.email.trim()
          : generateAutoEmail(rawUsername);

      if (email) {
        existingEmails.push(email.toLowerCase());
      }

      // Validasi profile dan dapatkan vendorPackageId
      let profileData = null;
      if (
        row.profile &&
        row.profile.toString().trim() !== "" &&
        row.memberType != "static"
      ) {
        profileData = await getVendorPackageIdByProfile(
          row.profile.trim(),
          req.userId,
          mikrotikSelect,
          row.memberType,
        );

        if (!profileData.success) {
          rowErrors.push({
            field: "profile",
            message: profileData.message,
          });
        }
      } else {
        const getVendorPackage = await VendorPackage.findOne({
          where: {
            companyInformationId: vendor.companyInformationId,
            name: row.profile.trim(),
          },
        });

        if (getVendorPackage) {
          profileData = {
            success: true,
            vendorPackageId: getVendorPackage.id,
            price: row.price,
            profileName: row.profile.trim(),
            packagePrice: getVendorPackage.price,
          };
        } else {
          rowErrors.push({
            field: "profile",
            message: "Paket tidak ditemukan",
          });
        }
      }

      // Check duplicate username di database
      if (rawUsername) {
        const isDuplicate = await checkDuplicateUsername(
          rawUsername,
          mikrotikSelect,
        );
        if (isDuplicate) {
          rowErrors.push({
            field: "username",
            message: "Username sudah terdaftar di database",
          });
        }
      }

      // Check duplicate email di database (jika email diisi manual)
      if (row.email && row.email.toString().trim() !== "") {
        const isDuplicateEmail = await checkDuplicateEmail(row.email.trim());
        if (isDuplicateEmail) {
          rowErrors.push({
            field: "email",
            message: "Email sudah terdaftar di database",
          });
        }
      }

      // Simpan hasil validasi
      validationResults.push({
        row: rowNumber,
        data: {
          name: row.name,
          username: row.username,
          email: row.email || "(auto-generate)",
          whatsappNo: row.whatsappNo,
          profile: row.profile,
          memberType: row.memberType,
          price: row.price || profileData?.price || "",
          billingDate: row.billingDate || "",
          useRadius: row.useRadius || "false",
          autoIsolir: row.autoIsolir || "true",
          address: row.address || "",
          dueDateInterval: row.dueDateInterval || "",
          isolirInterval: row.isolirInterval || "",
          billingType: row.billingType || "",
        },
        isValid: rowErrors.length === 0,
        errors: rowErrors,
        profileData: profileData?.success ? profileData : null,
      });
    }

    // 7. Cek apakah ada error
    const errorRows = validationResults.filter((r) => !r.isValid);
    const validRows = validationResults.filter((r) => r.isValid);

    // Jika ada error, kembalikan semua error tanpa processing
    if (errorRows.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Ditemukan ${errorRows.length} baris dengan error. Perbaiki error terlebih dahulu sebelum upload.`,
        totalRows: excelData.length,
        validCount: validRows.length,
        errorCount: errorRows.length,
        errors: errorRows.map((err) => ({
          row: err.row,
          data: err.data,
          errors: err.errors,
        })),
      });
    }

    // 8. Jika semua valid, proses data
    // Check subscription limit
    const cekPermission = await cekPackagesVendors({
      userId: req.userId,
      name: "member_cerate",
      useRadius: false,
    });

    if (!cekPermission.success) {
      return res.json({
        success: cekPermission.success,
        message: cekPermission.message,
      });
    }

    // 9. Get billing configuration
    const billing = await VendorBilling.findOne({
      where: { userId: req.userId },
    });

    const defaultBillingDate = billing?.billingDate || 1;

    // 10. Get rekening untuk admin fee
    const cekRekening = await RekeningVendor.findOne({
      where: { userId: req.userId },
    });

    let adminFee = 0;
    if (cekRekening && cekRekening.vendorPaymentType !== "default") {
      adminFee = cekRekening.customerAdminFee;
    }

    // 11. Process dan insert data
    const salt = await bcrypt.genSalt();
    const membersToCreate = [];

    for (let i = 0; i < validRows.length; i++) {
      const validRow = validRows[i];
      const row = excelData[validRow.row - 2]; // Get original row data

      // Username dari Excel (tanpa sanitasi)
      const username = row.username.toString();

      // Generate atau use email (auto-generate jika kosong atau format tidak valid)
      const email =
        row.email && row.email.toString().trim() !== "" && isValidEmail(row.email)
          ? row.email.trim()
          : generateAutoEmail(username);

      // Hash password
      const hashedPassword = await bcrypt.hash(row.password.toString(), salt);

      // Parse boolean values
      const useRadius = parseBoolean(row.useRadius);
      const autoSuspend = parseBoolean(row.autoIsolir);

      // Get price from profile or use custom price
      const price =
        row.price && row.price !== ""
          ? parseFloat(row.price)
          : validRow.profileData.packagePrice;

      // Get billing date
      const billingDate =
        row.billingDate && row.billingDate !== ""
          ? parseInt(row.billingDate)
          : defaultBillingDate;

      const dueDateInterval = parseInt(row.dueDateInterval) || 5;
      const isolirInterval = parseInt(row.isolirInterval) || 0;

      const billingType =
        row.billingType && row.billingType !== ""
          ? row.billingType.toString().toLowerCase()
          : "fixed";

      // Prepare user data
      const userData = {
        name: row.name.trim(),
        email: email,
        password: hashedPassword,
        verifiedAt: new Date(),
        role: "member",
      };

      // Prepare member data
      const memberData = {
        customerCode: Math.floor(Math.random() * 9000000000) + 1000000000,
        vendorId: vendor.id,
        username: username,
        password: row.password.toString(),
        profile: validRow.profileData.profileName,
        price: price,
        vendorPackageId: validRow.profileData.vendorPackageId,
        whatsappNo: row.whatsappNo.toString(),
        address: row.address || '',
        isolir: false,
        useRadius: useRadius,
        memberType: row.memberType.toLowerCase(),
        autoSuspend: autoSuspend,
        billingDate: billingDate.toString(),
        billingType: billingType,
        dueDateInterval: dueDateInterval,
        isolirInterval: isolirInterval,
        vendorRegionId: vendorRegionId || null,
        status: 1,
        isConnected: false,
      };

      // Store for bulk creation
      membersToCreate.push({ userData, memberData });
    }

    // 12. Bulk create users and members
    const createdMembers = [];

    for (const item of membersToCreate) {
      // Create user
      const user = await Users.create(item.userData);

      // Create member
      item.memberData.userId = user.id;
      const member = await Member.create(item.memberData);

      // Create initial payment
      const payment = await HistoryPayment.create({
        invoiceId: await generateInvoiceIDCustomer(),
        paymentId: null,
        paymentMethod: null,
        title: `Tagihan bulan ${DateTime.now()
          .setZone("Asia/Jakarta")
          .toLocaleString({ month: "long", year: "numeric" })}`,
        name: item.userData.name,
        paymentType: "payment_subscription",
        amount: item.memberData.price,
        totalAmount: item.memberData.price,
        adminFee: adminFee,
        description: "Tagihan Internet " + item.userData.name,
        status: "PENDING",
        monthYear: DateTime.now().setZone("Asia/Jakarta").toFormat("yyyy-MM"),
        memberId: member.id,
        vendorId: vendor.id,
      });

      createdMembers.push({
        customerCode: member.customerCode,
        username: member.username,
        name: item.userData.name,
        email: item.userData.email,
      });
    }

    // 13. Return success response
    return res.json({
      success: true,
      message: `Berhasil menambahkan ${createdMembers.length} pelanggan`,
      data: {
        totalRows: excelData.length,
        successCount: createdMembers.length,
        errorCount: 0,
        members: createdMembers,
      },
    });
  } catch (error) {
    console.error("Error upload Excel:", error);
    Sentry.captureException(error);

    return res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat upload Excel",
      error: error.message,
    });
  }
};

export const bulkIsolatePreview = async (req, res) => {
  try {
    const { monthYear } = req.query; // format: 'YYYY-MM'
    if (!monthYear) {
      return res
        .status(400)
        .json({ success: false, message: "Periode (monthYear) wajib di isi." });
    }

    // Gunakan startOf('day') agar perbandingan hanya pada tanggal, bukan jam
    const [yearStr, monthStr] = monthYear.split("-");
    const year = parseInt(yearStr);
    const month = parseInt(monthStr);

    const getVendorBilling = await VendorBilling.findOne({
      where: {
        userId: req.userId,
      },
    });

    if (isNaN(year) || isNaN(month)) {
      return res.status(400).json({
        success: false,
        message: "Format Periode (YYYY-MM) tidak valid.",
      });
    }

    // Gunakan startOf('day') agar perbandingan hanya pada tanggal, bukan jam
    const today = DateTime.now().setZone("Asia/Jakarta").startOf("day");

    // 1. Permission-based filtering for Member
    const memberWhere = {
      autoSuspend: true,
      isolir: false,
      status: 1, // Aktif
    };

    // Region Access Control for Sub-Users
    const companyInfo = await CompanyInformation.findOne({ where: { userId: req.userId } });
    const totalRegions = companyInfo ? await VendorRegion.count({ where: { companyInformationId: companyInfo.id } }) : 0;

    if (req.userChildId && req.regionAccessList && totalRegions > 0) {
      memberWhere.vendorRegionId = {
        [Op.or]: [
          { [Op.in]: req.regionAccessList.split(",") },
          { [Op.is]: null },
          { [Op.eq]: 0 },
          { [Op.eq]: "" }
        ]
      };
    }

    // 2. Cari invoice yang pending/failed untuk periode ini
    const invoices = await HistoryPayment.findAll({
      where: {
        monthYear: monthYear,
        status: { [Op.in]: ["PENDING", "FAILED"] },
        paymentType: "payment_subscription",
      },
      include: [
        {
          model: Member,
          where: memberWhere,
          include: [
            {
              model: Users,
              as: "user",
              attributes: ["name", "email"],
            },
            {
              model: Vendor,
              required: true,
              where: {
                userId: req.userId,
              },
              include: [{ model: VendorMikrotik }],
            },
            {
              model: VendorPackage,
              attributes: ["name"],
            },
          ],
        },
      ],
    });

    const candidates = [];

    for (const inv of invoices) {
      const member = inv.member;
      if (!member) continue;

      const billingDay =
        Number(member.billingDate) || Number(getVendorBilling.billingDate);
      const totalInterval =
        (Number(member.dueDateInterval) || 0) +
        (Number(member.isolirInterval) || 0);
      // Buat tanggal tagihan
      const [year, month] = monthYear.split("-").map(Number);
      let billingDateObj = DateTime.fromObject(
        { year, month, day: billingDay },
        { zone: "Asia/Jakarta" },
      );

      const isolateDate = billingDateObj
        .plus({ days: totalInterval })
        .startOf("day");

      if (isolateDate <= today) {
        candidates.push({
          id: member.id,
          name: member.user.name,
          username: member.username,
          customerCode: member.customerCode,
          packageName: member.vendor_package?.name || "-",
          billingDate: member.billingDate,
          dueDateInterval: member.dueDateInterval,
          isolirInterval: member.isolirInterval,
          isolateDate: isolateDate.toFormat("yyyy-MM-dd"),
          amount: inv.amount,
          totalAmount: inv.totalAmount,
          invoiceId: inv.invoiceId,
        });
      }
    }

    return res.json({
      success: true,
      data: candidates,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const bulkIsolateExecute = async (req, res) => {
  const { memberIds } = req.body;
  if (!memberIds || !Array.isArray(memberIds)) {
    return res.status(400).json({
      success: false,
      message: "Parameter memberIds (array) wajib di isi.",
    });
  }

  let successCount = 0;
  let failedCount = 0;
  const errors = [];
  const clientMikrotikMap = new Map();

  try {
    // 1. Ambil semua data member yang terpilih
    const memberWhere = { id: { [Op.in]: memberIds } };
    const companyInfo = await CompanyInformation.findOne({ where: { userId: req.userId } });
    const totalRegions = companyInfo ? await VendorRegion.count({ where: { companyInformationId: companyInfo.id } }) : 0;

    if (req.userChildId && req.regionAccessList && totalRegions > 0) {
      memberWhere.vendorRegionId = {
        [Op.or]: [
          { [Op.in]: req.regionAccessList.split(",") },
          { [Op.is]: null },
          { [Op.eq]: 0 },
          { [Op.eq]: "" }
        ]
      };
    }

    const members = await Member.findAll({
      where: memberWhere,
      include: [
        { model: Users, as: "user" },
        {
          model: Vendor,
          required: true,
          where: { userId: req.userId },
          attributes: ["vendorMikrotikId"],
        },
      ],
    });

    if (members.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Tidak ada pelanggan valid yang ditemukan.",
      });
    }

    // 2. Koneksi ke semua Mikrotik yang dibutuhkan
    const uniqueMikrotikIds = [
      ...new Set(members.map((m) => m.vendor.vendorMikrotikId)),
    ];
    for (const mikrotikId of uniqueMikrotikIds) {
      if (!mikrotikId) continue;
      try {
        const getMikrotikConfig = await VendorMikrotik.findOne({
          where: { id: mikrotikId },
          raw: true,
          nest: true,
        });

        if (getMikrotikConfig) {
          const clientMikrotik = new RouterOSAPI(
            paramsLogins(getMikrotikConfig),
          );
          await clientMikrotik.connect();
          clientMikrotikMap.set(mikrotikId, clientMikrotik);
        }
      } catch (err) {
        console.error(`Gagal konek Mikrotik ${mikrotikId}:`, err);
      }
    }

    // 3. Proses Isolir untuk setiap member
    for (const member of members) {
      try {
        const mikrotikId = member.vendor.vendorMikrotikId;
        const client = clientMikrotikMap.get(mikrotikId);

        if (client) {
          await isolateCustomer({
            clientMikrotik: client,
            getMember: member,
            connectionType: member.memberType,
            isolir: true,
            isDisabled: false,
          });

          await Member.update({ isolir: true }, { where: { id: member.id } });
          successCount++;
        } else {
          failedCount++;
          errors.push({
            id: member.id,
            name: member.user?.name,
            message: "Koneksi Mikrotik tidak tersedia.",
          });
        }
      } catch (err) {
        console.error(`Error isolating member ${member.id}:`, err);
        failedCount++;
        errors.push({
          id: member.id,
          name: member.user?.name,
          message: err.toString(),
        });
      }
    }
  } catch (error) {
    console.error("Bulk Isolate Execution Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Terjadi kesalahan sistem." });
  } finally {
    // 4. Tutup semua koneksi
    for (const [id, client] of clientMikrotikMap.entries()) {
      if (client) {
        try {
          client.close();
        } catch (e) {}
      }
    }
  }

  return res.json({
    success: true,
    message: `Selesai: ${successCount} berhasil, ${failedCount} gagal.`,
    data: { successCount, failedCount, errors },
  });
};

export const updateMemberPort = async (req, res) => {
  try {
    const customerCode = req.params.id;
    const { odpPort } = req.body;

    const member = await Member.findOne({
      where: { customerCode: customerCode },
    });

    if (!member) {
      return res
        .status(404)
        .json({ success: false, message: "Pelanggan tidak ditemukan" });
    }

    // Validation if port is provided
    if (odpPort && member.vendorOdpId) {
      const ODP = await VendorOdp.findByPk(member.vendorOdpId);
      if (ODP) {
        if (odpPort < 1 || odpPort > ODP.totalPort) {
          return res.status(400).json({
            success: false,
            message: `Nomor port harus antara 1 sampai ${ODP.totalPort}`,
          });
        }

        const existingPortMember = await Member.findOne({
          where: {
            vendorOdpId: member.vendorOdpId,
            odpPort: odpPort,
            id: { [Op.not]: member.id },
          },
        });

        if (existingPortMember) {
          return res.status(400).json({
            success: false,
            message: `Port ${odpPort} sudah digunakan oleh pelanggan lain`,
          });
        }
      }
    }

    await member.update({ odpPort: odpPort || null });

    return res.json({
      success: true,
      message: "Port berhasil diperbarui",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const bulkUpdatePort = async (req, res) => {
  const t = await db.transaction();
  try {
    const { updates } = req.body; // updates: [{ customerCode: '...', odpPort: 12 }, ...]

    if (!updates || !Array.isArray(updates)) {
      await t.rollback();
      return res.status(400).json({
        success: false,
        message: "Data update tidak valid atau kosong",
      });
    }

    for (const update of updates) {
      const { customerCode, odpPort } = update;
      const member = await Member.findOne({
        where: { customerCode },
        transaction: t,
      });

      if (!member) continue;

      // Validation
      if (odpPort && member.vendorOdpId) {
        const ODP = await VendorOdp.findByPk(member.vendorOdpId, {
          transaction: t,
        });
        if (ODP) {
          if (odpPort < 1 || odpPort > ODP.totalPort) {
            throw new Error(
              `Pelanggan ${customerCode}: Port ${odpPort} di luar kapasitas ODP ${ODP.name}`,
            );
          }

          const existingPort = await Member.findOne({
            where: {
              vendorOdpId: member.vendorOdpId,
              odpPort: odpPort,
              id: { [Op.not]: member.id },
            },
            transaction: t,
          });

          if (existingPort) {
            throw new Error(
              `Pelanggan ${customerCode}: Port ${odpPort} sudah digunakan oleh pelanggan lain`,
            );
          }
        }
      }

      await member.update({ odpPort: odpPort || null }, { transaction: t });
    }

    await t.commit();
    return res.json({
      success: true,
      message: "Semua port berhasil diperbarui",
    });
  } catch (error) {
    await t.rollback();
    console.error(error);
    return res
      .status(400)
      .json({ success: false, message: error.message || error.toString() });
  }
};

export const listUnassignedMember = async (req, res) => {
  try {
    const getCompany = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    if (!getCompany) {
      return res.json({ success: true, data: [] });
    }

    const getAllVendor = await Vendor.findAll({
      where: { companyInformationId: getCompany.id },
      attributes: ["id"],
    });

    const vendorIds = getAllVendor.map((item) => item.id);

    const list = await Member.findAll({
      where: {
        [Op.or]: [
          { vendorOdpId: null },
          { vendorOdpId: 0 },
          { vendorOdpId: "" },
        ],
        vendorId: { [Op.in]: vendorIds },
      },
      include: [{ model: Users, attributes: ["name"] }],
      attributes: ["id", "customerCode", "username"],
    });

    return res.json({ success: true, data: list });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const assignMemberToOdp = async (req, res) => {
  try {
    const { customerCode, vendorOdpId, odpPort } = req.body;

    const member = await Member.findOne({ where: { customerCode } });
    if (!member)
      return res
        .status(404)
        .json({ success: false, message: "Pelanggan tidak ditemukan" });

    // Handle Unassign (hapus mapping)
    if (!vendorOdpId) {
      await member.update({ vendorOdpId: null, odpPort: null });
      return res.json({
        success: true,
        message: "Mapping pelanggan berhasil dihapus",
      });
    }

    const ODP = await VendorOdp.findByPk(vendorOdpId);
    if (!ODP)
      return res
        .status(404)
        .json({ success: false, message: "ODP tidak ditemukan" });

    if (odpPort) {
      if (odpPort < 1 || odpPort > ODP.totalPort) {
        return res
          .status(400)
          .json({ success: false, message: `Port harus 1-${ODP.totalPort}` });
      }

      const existing = await Member.findOne({
        where: { vendorOdpId, odpPort, id: { [Op.not]: member.id } },
      });
      if (existing)
        return res
          .status(400)
          .json({ success: false, message: `Port ${odpPort} sudah terpakai` });
    }

    await member.update({ vendorOdpId, odpPort: odpPort || null });

    return res.json({
      success: true,
      message: "Pelanggan berhasil dipasangkan ke ODP",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
export const aiAnalyzeDisconnect = async (req, res) => {
  try {
    const { id } = req.params;

    // 1. Get Member Detail
    const member = await Member.findOne({
      where: { id },
      include: [
        { model: VendorOdp, required: false },
        {
          model: Vendor,
          include: [{ model: VendorMikrotik }],
        },
        { model: Users, attributes: ["name", "email"] },
      ],
      attributes: { include: ["useRadius"] }, // Pastikan useRadius termasuk
    });

    if (!member) {
      return res
        .status(404)
        .json({ success: false, message: "Pelanggan tidak ditemukan" });
    }

    const mikrotikConfig = member.vendor?.vendor_mikrotik;
    if (!mikrotikConfig) {
      return res.status(400).json({
        success: false,
        message: "Konfigurasi Mikrotik tidak ditemukan",
      });
    }

    // 2. Fetch specialized logs & LIVE status based on memberType
    let logs = [];
    let liveStatus = { status: "Pending", detail: null };
    let technicalData = {
      routerStatus: "Checking",
      systemResources: null,
      interfaces: null,
      queues: null,
      userDetail: null,
      pingTest: null,
      neighborInfo: null,
      errorMessage: null,
    };

    const clientMikrotik = new RouterOSAPI(paramsLogins(mikrotikConfig));

    try {
      await clientMikrotik.connect();
      technicalData.routerStatus = "Online";

      // A. Ambil Semua Logs dulu, baru filter di Javascript
      const allLogs = await clientMikrotik.write("/log/print");
      // Ambil caller-id untuk PPP
      let callerId = null;
      let customerIp = null
      if (member.memberType === "ppoe") {
        const pppActive = await clientMikrotik.write("/ppp/active/print", [
          `?name=${member.username}`,
        ]);
        if (pppActive.length > 0) {
          customerIp = pppActive[0]['address']
          callerId = pppActive[0]['caller-id'];
        }
      }

      if (member.memberType === "hotspot") {
        const pppActive = await clientMikrotik.write("/ip/hotspot/active/print", [
          `?user=${member.username}`,
        ]);
        if (pppActive.length > 0) {
          customerIp = pppActive[0]['address']
          callerId = pppActive[0]['mac-address'];
        }
      }
      
      // Filter logs - 2 step: topics dulu, lalu message
      const topicsFilter = member.memberType === 'ppoe' ? 'pppoe' : member.memberType;
      
      const filteredByTopics = allLogs.filter(l => {
        const topics = (l.topics || '').toLowerCase();
        return topics.includes(topicsFilter);
      });
      
      logs = filteredByTopics.filter(l => {
        const message = (l.message || '').toLowerCase();
        const username = member.username.toLowerCase();
        
        // Cek cocok dengan username, callerId, atau customerIp
        const matchUsername = message.includes(username);
        const matchCallerId = callerId && message.includes(callerId.toLowerCase());
        const matchIp = customerIp && message.includes(customerIp);
        
        return matchUsername || matchCallerId || matchIp;
      }).slice(-20);
    
      // B. Ambil Status LIVE & Identifikasi IP untuk Ping
      let targetIp = null;
      let activeSession = null;
      let userListDetail = null;

      if (member.memberType === "ppoe") {
        // Fetch Active PPP Session
        const pppActive = await clientMikrotik.write("/ppp/active/print", [
          `?name=${member.username}`,
        ]);
        // Fetch PPP Secret (User List detail)
        const pppSecrets = await clientMikrotik.write("/ppp/secret/print", [
          `?name=${member.username}`,
        ]);

        activeSession = pppActive.length > 0 ? pppActive[0] : null;
        userListDetail = pppSecrets.length > 0 ? pppSecrets[0] : null;

        if (activeSession) {
          liveStatus = {
            status: "Sesi Aktif Ditemukan",
            detail: activeSession,
          };
          targetIp = activeSession.address;
        } else {
          liveStatus = {
            status: "Sesi Tidak Ditemukan",
            detail: userListDetail
              ? "User Terdaftar (Offline)"
              : "User Tidak Terdaftar",
          };
        }
      } else if (member.memberType === "hotspot") {
        // Fetch Active Hotspot Session
        const hotspotActive = await clientMikrotik.write(
          "/ip/hotspot/active/print",
          [`?user=${member.username}`],
        );
        // Fetch Hotspot User (User List detail)
        const hotspotUsers = await clientMikrotik.write(
          "/ip/hotspot/user/print",
          [`?name=${member.username}`],
        );
        activeSession = hotspotActive.length > 0 ? hotspotActive[0] : null;
        userListDetail = hotspotUsers.length > 0 ? hotspotUsers[0] : null;
        
        if (activeSession) {
          liveStatus = {
            status: "Sesi Hotspot Aktif",
            detail: activeSession,
            uptime: userListDetail ? userListDetail.uptime : "",
          };
          targetIp = activeSession.address;
        } else {
          liveStatus = {
            status: "Sesi Hotspot Tidak Aktif",
            detail: userListDetail
              ? "Hotspot User Terdaftar (Offline)"
              : "Hotspot User Tidak Ditemukan",
            uptime: userListDetail ? userListDetail.uptime : "",
          };
        }
      } else if (member.memberType === "static") {
        const arp = await clientMikrotik.write("/ip/arp/print", [
          `?address=${member.username}`,
        ]);
        if (arp.length > 0) {
          liveStatus = {
            status: "Perangkat Terdeteksi di ARP",
            detail: arp[0],
          };
          targetIp = member.username;
        } else {
          liveStatus = { status: "Perangkat Tidak Terdeteksi di ARP" };
        }
      }
    
      // E. System Resources
      const systemResources = await clientMikrotik.write(
        "/system/resource/print",
      );
      if (systemResources.length > 0) {
        systemResources[0].uptime = formatUptime(systemResources[0].uptime);
        technicalData.systemResources = systemResources[0];
      }

      // F. Interface & Queues
      technicalData.interfaces = await clientMikrotik.write("/interface/print");
      technicalData.queues = await clientMikrotik.write("/queue/simple/print");

      // G. User Detail (Summary of BOTH active and user list)
      technicalData.activeSession = activeSession;
      technicalData.userListEntry = userListDetail;
      technicalData.userDetail = userListDetail; // compatibility with old structure
    } catch (err) {
      console.error("Mikrotik Diagnostic Error:", err);
      technicalData.routerStatus = "Offline / Connection Failed";
      technicalData.errorMessage = err.message;
      liveStatus.status = "Error: Tidak bisa menjangkau Router Pusat";
    } finally {
      await clientMikrotik.close();
    }

    // 3. Analyze ODP status (Cluster Analysis)
    let odpStat = { totalMembers: 0, disconnectCount: 0, failRate: 0 };
    if (member.vendorOdpId) {
      const odpMembers = await Member.findAll({
        where: { vendorOdpId: member.vendorOdpId },
        attributes: ["id", "isConnected"],
      });

      odpStat.totalMembers = odpMembers.length;
      odpStat.disconnectCount = odpMembers.filter((m) => !m.isConnected).length;
      odpStat.failRate = (odpStat.disconnectCount / odpStat.totalMembers) * 100;
    }

    // 4. Fetch Radius Logs
    const radiusLogs = await RadiusAuthLog.findAll({
      where: { username: member.username },
      order: [["createdAt", "DESC"]],
      limit: 5,
    });

    // 5. Fetch Pending Invoices (Unpaid Months)
    const pendingInvoices = await HistoryPayment.findAll({
      where: {
        memberId: member.id,
        status: { [Op.notIn]: ["SUCCESS"] },
      },
      order: [["createdAt", "DESC"]],
    });

    const pendingMonths = pendingInvoices.map((inv) => {
      const date = DateTime.fromJSDate(inv.createdAt);
      return date.setLocale("id").toFormat("MMMM yyyy");
    });

    const paymentStatus = {
      isPaid: pendingMonths.length === 0,
      pendingMonths: pendingMonths,
      lastInvoice:
        pendingInvoices.length > 0
          ? `${pendingInvoices[0].invoiceId} (${pendingInvoices[0].status})`
          : "N/A",
    };

    // 6. Call AI Analysis Service
    const aiResult = await AiCustomerAnalysisService.analyzeDisconnect(
      member,
      logs,
      odpStat,
      radiusLogs,
      paymentStatus,
      liveStatus,
      technicalData,
    );

    return res.json(aiResult);
  } catch (error) {
    console.error("AI Analyze Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateMemberSimple = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, latitude, longitude, memberId } = req.body;
    const files = req.files || {};
    const imageHomeFile = files.imageHomeFile;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });
    if (!company) {
      return res.status(404).json({ success: false, message: "Perusahaan tidak ditemukan" });
    }
    const member = await Member.findByPk(id);
    if (!member) {
      return res.status(404).json({ success: false, message: "Pelanggan tidak ditemukan" });
    }
    // Update member coordinates and parent
    const updateMember = {};
    if (latitude !== undefined) updateMember.latitude = latitude;
    if (longitude !== undefined) updateMember.longitude = longitude;
    if (memberId !== undefined) updateMember.memberId = memberId || null;
    if (Object.keys(updateMember).length > 0) {
      await Member.update(updateMember, { where: { id } });
    }
    // Update user name
    if (name) {
      await Users.update({ name }, { where: { id: member.userId } });
    }
    // Upload image if provided
    if (imageHomeFile) {
      if (member.imageHome) {
        try { await deleteFromGallery(member.imageHome); } catch (e) {}
      }
      const uploads = await uploadToGallery(
        imageHomeFile.tempFilePath,
        imageHomeFile.name,
        imageHomeFile.mimetype,
      );
      if (uploads.success) {
        await Member.update({ imageHome: uploads.url }, { where: { id } });
      }
    }
    return res.json({ success: true, message: "Data pelanggan berhasil diperbarui" });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateLocation = async (req, res) => {
  try {
    const { id } = req.params;
    const { latitude, longitude, memberId } = req.body;

    const updatePayload = {};
    if (Object.prototype.hasOwnProperty.call(req.body, 'latitude')) updatePayload.latitude = latitude;
    if (Object.prototype.hasOwnProperty.call(req.body, 'longitude')) updatePayload.longitude = longitude;
    if (Object.prototype.hasOwnProperty.call(req.body, 'memberId')) updatePayload.memberId = memberId;

    if (Object.keys(updatePayload).length === 0) {
      return res.status(400).json({
        success: false,
        message: "Payload tidak lengkap (latitude, longitude, atau memberId wajib disertakan)",
      });
    }

    const [affectedRows] = await Member.update(
      updatePayload,
      { where: { id } }
    );

    if (affectedRows === 0) {
      // Cek apakah data memang ada tapi tidak ada perubahan
      const memberExists = await Member.findByPk(id);
      if (!memberExists) {
        return res.status(404).json({
          success: false,
          message: "Data pelanggan tidak ditemukan",
        });
      }
    }

    return res.json({
      success: true,
      message: "Data pelanggan berhasil diperbarui",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
