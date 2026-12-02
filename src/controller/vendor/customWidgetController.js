import * as Sentry from "@sentry/node";
import { Op, fn, col } from "sequelize";
import { DateTime } from "luxon";
import VendorCustomWidget from "../../models/VendorCustomWidget.js";
import Vendor from "../../models/Vendor.js";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import VendorVoucher from "../../models/VendorVoucher.js";
import TaskManagement from "../../models/TaskManagement.js";
import TaskGroup from "../../models/TaskGroup.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import UserPermissions from "../../models/UserPermissions.js";
import CollectorCollection from "../../models/CollectorCollection.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import Users from "../../models/Users.js";
import VendorRegion from "../../models/VendorRegion.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import VendorPackage from "../../models/VendorPackage.js";
import { hasPermission } from "../../helper/ispScope.js";
import VendorOdp from "../../models/vendorOdp.js";
import FinanceService from "../../services/FinanceService.js";

// Registry relasi yang bisa dipakai untuk grouping/label, dipetakan per path.
// Format: { <alias/relasi>: { model, as?, field } }
// Alias dipakai agar jalur nested (mis. "vendorOdp.vendorMikrotik") bisa di-resolve
// walau nama model di Sequelize berbeda dengan alias relasi.
const RELATION_PATHS = {
  vendor: { model: Vendor, as: "vendor" },
  vendorRegion: { model: VendorRegion, as: "vendorRegion" },
  vendor_package: { model: VendorPackage, as: "vendor_package" },
  vendor_odp: { model: VendorOdp, as: "vendor_odp" },
  vendor_mikrotik: { model: VendorMikrotik, as: "vendor_mikrotik" },
  company_information: { model: CompanyInformation, as: "company_information" },
  user: { model: Users, as: "user" },
  Member: { model: Member, as: "Member" },
  task_group: { model: TaskGroup, as: "task_group", field: "name" },
};

// Bangun struktur include bersarang dari path relasi (mis. "VendorOdp.VendorMikrotik.name")
// dan kembalikan expression kolom lengkap untuk group by / label.
// Setiap segmen path adalah key di RELATION_PATHS (memakai alias relasi Sequelize sebenarnya).
const buildRelationGrouping = (path) => {
  const segments = String(path).split(".");
  const field = segments.pop();
  const includeStack = [];
  let currentLevel = includeStack;
  const aliasSegments = [];

  for (const key of segments) {
    const def = RELATION_PATHS[key];
    if (!def) return null;
    const alias = def.as || key;
    const node = {
      model: def.model,
      as: alias,
      attributes: [],
      required: false,
      include: [],
    };
    currentLevel.push(node);
    currentLevel = node.include;
    aliasSegments.push(alias);
  }

  const prune = (nodes) => {
    for (const node of nodes) {
      if (node.include && node.include.length === 0) delete node.include;
      else if (node.include) prune(node.include);
    }
  };
  prune(includeStack);

  const columnRef = `${aliasSegments.join(".")}.${field}`;
  return { include: includeStack, columnRef };
};

const mergeIncludes = (base = [], extra = []) => {
  const result = [...base];
  for (const node of extra) {
    const existing = result.find((n) => n.as === node.as);
    if (!existing) result.push(node);
  }
  return result;
};

// Helper function to get vendor IDs based on user permissions
const getVendorIdsByPermission = async (req, mikrotikId = null) => {
  try {
    const getUserPermission = await UserPermissions.findOne({
      where: {
        userId: Number(req["userChildId"]) || Number(req.userId),
      },
    });

    if (!getUserPermission || !getUserPermission.mikrotikAccessList) {
      return [];
    }

    const mikrotikAccessList = getUserPermission.mikrotikAccessList
      .split(",")
      .map((item) => Number(item));

    let whereVendor = {
      vendorMikrotikId: {
        [Op.in]: mikrotikAccessList,
      },
    };

    // If specific mikrotikId is provided, filter by it
    if (mikrotikId) {
      whereVendor.vendorMikrotikId = Number(mikrotikId);
    }

    const vendors = await Vendor.findAll({
      where: whereVendor,
      attributes: ["id"],
    });

    return vendors.map((v) => v.id);
  } catch (error) {
    console.error("Error getting vendor IDs by permission:", error);
    return [];
  }
};

// Helper function to get company ID from user
const getCompanyIdByUser = async (req) => {
  try {
    const company = await CompanyInformation.findOne({
      where: {
        userId: req.userId,
      },
      attributes: ["id"],
    });

    return company ? company.id : null;
  } catch (error) {
    console.error("Error getting company ID:", error);
    return null;
  }
};

// Available models for widget configuration - whitelist for security
const AVAILABLE_MODELS = {
  member: {
    model: Member,
    label: "Pelanggan",
    columns: [
      { key: "customerCode", label: "ID Pelanggan", type: "string" },
      { key: "username", label: "Username", type: "string" },
      { key: "user.name", label: "Nama", type: "relation", listable: true },
      { key: "user.email", label: "Email", type: "relation", listable: true },
      { key: "whatsappNo", label: "No. WhatsApp", type: "string" },
      { key: "nik", label: "NIK", type: "string" },
      { key: "address", label: "Alamat", type: "string" },
      { key: "profile", label: "Profile", type: "string" },
      { key: "price", label: "Harga", type: "number", aggregatable: true },
      {
        key: "isolir",
        label: "Status Isolir",
        type: "boolean",
        options: [
          { value: true, label: "Terisolir", color: "#D12A2A" },
          { value: false, label: "Aktif", color: "#D1AD2A" },
        ],
      },
      {
        key: "status",
        label: "Status",
        type: "number",
        options: [
          { value: 1, label: "Aktif", color: "#E8D551" },
          { value: 0, label: "Disable", color: "#8FC9C1" },
        ],
      },
      { key: "memberType", label: "Servis", type: "string" },
      { key: "createdAt", label: "Tanggal Daftar", type: "date" },
      { key: "updatedAt", label: "Tanggal Update", type: "date" },
      { key: "vendor.name", label: "Mitra (User Vendor)", type: "relation" },
      { key: "vendor.company_information.name", label: "Mitra (Perusahaan)", type: "relation" },
      { key: "vendorRegion.name", label: "Wilayah", type: "relation" },
      { key: "vendor_odp.name", label: "ODP", type: "relation" },
      { key: "vendor_odp.vendor_mikrotik.name", label: "Server", type: "relation" },
      { key: "vendor_package.name", label: "Paket", type: "relation" },
    ],
    dateColumns: ["createdAt", "updatedAt"],
    defaultVendorField: "vendorId",
  },
  history_payment: {
    model: HistoryPayment,
    label: "Riwayat Pembayaran",
    isFinance: true,
    columns: [
      { key: "id", label: "ID", type: "number" },
      { key: "invoiceId", label: "No. Invoice", type: "string" },
      { key: "title", label: "Judul", type: "string" },
      { key: "name", label: "Nama", type: "string" },
      {
        key: "status",
        label: "Status",
        type: "string",
        options: [
          { value: "SUCCESS", label: "Sukses", color: "#10b981" },
          { value: "PENDING", label: "Pending", color: "#8FC9C1" },
          { value: "FAILED", label: "Gagal", color: "#ef4444" },
          { value: "CANCEL", label: "Dibatalkan", color: "#9ca3af" },
        ],
      },
      { key: "paymentMethod", label: "Metode Pembayaran", type: "string" },
      { key: "amount", label: "Jumlah", type: "number", aggregatable: true },
      {
        key: "adminFee",
        label: "Biaya Admin",
        type: "number",
        aggregatable: true,
      },
      {
        key: "totalAmount",
        label: "Total",
        type: "number",
        aggregatable: true,
      },
      { key: "monthYear", label: "Bulan/Tahun", type: "string" },
      { key: "createdAt", label: "Tanggal", type: "date" },
    ],
    dateColumns: ["createdAt", "updatedAt", "monthYear"],
    defaultVendorField: "vendorId",
    filterOptions: [
      {
        key: "status",
        label: "Status Pembayaran",
        type: "select",
        options: [
          { value: "SUCCESS", label: "Sukses", color: "#10b981" },
          { value: "PENDING", label: "Pending", color: "#f59e0b" },
          { value: "FAILED", label: "Gagal", color: "#ef4444" },
          { value: "CANCEL", label: "Dibatalkan", color: "#9ca3af" },
        ],
      },
    ],
  },
  task: {
    model: TaskManagement,
    label: "Manajemen Tugas",
    columns: [
      { key: "id", label: "ID", type: "number" },
      { key: "title", label: "Judul", type: "string" },
      {
        key: "priority",
        label: "Prioritas",
        type: "string",
        options: [
          { value: "Tinggi", label: "Tinggi", color: "#ef4444" },
          { value: "Sedang", label: "Sedang", color: "#f59e0b" },
          { value: "Rendah", label: "Rendah", color: "#10b981" },
        ],
      },
      { key: "createdAt", label: "Tanggal Dibuat", type: "date" },
      { key: "updatedAt", label: "Tanggal Update", type: "date" },
    ],
    dateColumns: ["createdAt", "updatedAt"],
    defaultVendorField: null, // Task uses taskGroupId -> vendorId in TaskGroup
    vendorRelation: {
      model: TaskGroup,
      field: "vendorId",
      relationName: "task_group",
    },
  },
  collector_collection: {
    model: CollectorCollection,
    label: "Penagihan Kolektor",
    isFinance: true,
    columns: [
      { key: "id", label: "ID", type: "number" },
      { key: "amount", label: "Jumlah", type: "number", aggregatable: true },
      {
        key: "status",
        label: "Status Penagihan",
        type: "number",
        options: [
          { value: 1, label: "Tertagih", color: "#f59e0b" },
          { value: 2, label: "Sudah Setor", color: "#3b82f6" },
          { value: 3, label: "Setoran Diterima", color: "#10b981" },
        ],
      },
      { key: "createdAt", label: "Tanggal Penagihan", type: "date" },
    ],
    dateColumns: ["createdAt"],
    defaultVendorField: "vendorId",
    filterOptions: [
      {
        key: "status",
        label: "Status Penagihan",
        type: "select",
        options: [
          { value: 1, label: "Tertagih" },
          { value: 2, label: "Sudah Setor" },
          { value: 3, label: "Setoran Diterima" },
        ],
      },
    ],
  },
  catatan: {
    model: JournalVoucherDetail,
    label: "Catatan",
    isFinance: true,
    columns: [
      { key: "id", label: "ID", type: "number" },
      { key: "debit", label: "Debit", type: "number", aggregatable: true },
      { key: "credit", label: "Kredit", type: "number", aggregatable: true },
      { key: "description", label: "Keterangan", type: "string" },
      {
        key: "amountType",
        label: "Tipe Amout",
        type: "string",
        options: [
          { value: "DEBIT", label: "Debit", color: "#10b981" },
          { value: "CREDIT", label: "Kredit", color: "#ef4444" },
        ],
      },
      {
        key: "$chart_of_account.accountType$",
        label: "Tipe Akun",
        type: "string",
        options: [
          { value: "Aset", label: "Aset" },
          { value: "Kewajiban", label: "Kewajiban" },
          { value: "Ekuitas", label: "Ekuitas" },
          { value: "Pendapatan", label: "Pendapatan" },
          { value: "Beban", label: "Beban" },
        ],
      },
      { key: "$chart_of_account.accountName$", label: "Nama Akun", type: "string" },
      { key: "$journal_voucher.number$", label: "No. Jurnal", type: "string" },
      { key: "$journal_voucher.transDate$", label: "Tanggal Transaksi", type: "date" },
    ],
    dateColumns: ["$journal_voucher.transDate$"],
    defaultVendorField: null,
    vendorRelation: {
      model: JournalVoucher,
      field: "vendorId",
      relationName: "journal_voucher",
    },
  },
  financial_summary: {
    model: null,
    label: "Ringkasan Keuangan",
    isFinance: true,
    isVirtual: true,
    columns: [
      { key: "labaRugiBersih", label: "Laba/Rugi Bersih", type: "number", aggregatable: true },
      { key: "totalPendapatan", label: "Total Pendapatan", type: "number", aggregatable: true },
      { key: "totalBeban", label: "Total Pengeluaran", type: "number", aggregatable: true },
      { key: "totalAsset", label: "Total Aset", type: "number", aggregatable: true },
      { key: "totalLiability", label: "Total Kewajiban", type: "number", aggregatable: true },
      { key: "totalEquity", label: "Total Ekuitas", type: "number", aggregatable: true },
    ],
    dateColumns: ["createdAt"],
  },
  mitra: {
    model: CompanyInformation,
    label: "Mitra",
    columns: [
      { key: "name", label: "Nama Mitra", type: "string" },
      { key: "email", label: "Email", type: "string" },
      { key: "whatsappNo", label: "No. WhatsApp", type: "string" },
      {
        key: "status",
        label: "Status",
        type: "number",
        options: [
          { value: 1, label: "Aktif", color: "#10b981" },
          { value: 0, label: "Nonaktif", color: "#ef4444" },
        ],
      },
      { key: "createdAt", label: "Tanggal Bergabung", type: "date" },
      { key: "updatedAt", label: "Tanggal Update", type: "date" },
    ],
    dateColumns: ["createdAt", "updatedAt"],
    defaultVendorField: null,
    ispScope: true,
  },
};

// Human-friendly labels for date columns
const DATE_COLUMN_LABELS = {
  createdAt: "Tanggal Dibuat",
  updatedAt: "Tanggal Update",
  monthYear: "Periode Bulan",
  "$journal_voucher.transDate$": "Tanggal Transaksi",
};

// Get available models for widget creation
export const getAvailableModels = async (req, res) => {
  try {
    // Get related users to sync with coaController logic
    const getUsers = await Users.findAll({
      where: {
        userId: req.userId,
      },
    });

    const userIds = [req.userId, ...getUsers.map((item) => item.id)];

    // Fetch Chart of Accounts using the same logic as coaController
    const accounts = await ChartOfAccount.findAll({
      where: {
        [Op.or]: [
          { userId: null },
          { userId: { [Op.in]: userIds } },
        ],
      },
      order: [["accountName", "ASC"]],
    });

    const accountOptions = accounts.map(acc => ({
      value: acc.id,
      label: `[${acc.accountNo || acc.accountCode}] ${acc.accountName}`,
    }));

    const models = Object.entries(AVAILABLE_MODELS).map(([key, value]) => {
      let filterOptions = [...(value.filterOptions || [])];

      // Inject dynamic COA filter for 'catatan'
      if (key === "catatan") {
        filterOptions.push({
          key: "$chart_of_account.accountType$",
          label: "Tipe Akun",
          type: "select",
          options: [
            { value: "Aset", label: "Aset" },
            { value: "Kewajiban", label: "Kewajiban" },
            { value: "Ekuitas", label: "Ekuitas" },
            { value: "Pendapatan", label: "Pendapatan" },
            { value: "Beban", label: "Beban" },
          ],
        });
        filterOptions.push({
          key: "chartOfAccountId",
          label: "Nama Akun Spesifik",
          type: "select",
          options: accountOptions,
        });
      }

      return {
        id: key,
        label: value.label,
        columns: value.columns,
        dateColumns: (value.dateColumns || []).map((dc) => ({
          key: dc,
          label: DATE_COLUMN_LABELS[dc] || dc,
        })),
        filterOptions: filterOptions,
      };
    });

    return res.json({
      success: true,
      data: models,
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Get widget list for vendor (widgets are per company, not per vendor)
export const getWidgetList = async (req, res) => {
  try {
    const companyId = await getCompanyIdByUser(req);

    if (!companyId) {
      return res.status(404).json({
        success: false,
        message: "Company tidak ditemukan",
      });
    }

    const widgets = await VendorCustomWidget.findAll({
      where: {
        companyInformationId: companyId,
        isActive: true,
      },
      order: [["position", "ASC"]],
    });

    return res.json({
      success: true,
      data: widgets,
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Create new widget
export const createWidget = async (req, res) => {
  try {
    const companyId = await getCompanyIdByUser(req);

    if (!companyId) {
      return res.status(404).json({
        success: false,
        message: "Company tidak ditemukan",
      });
    }

    const {
      name,
      widgetType,
      sourceModel,
      aggregationType,
      aggregationColumn,
      dateFilterType,
      dateColumn,
      chartType,
      chartGroupBy,
      listColumns,
      listLimit,
      listSortColumn,
      listSortDirection,
      additionalFilters,
      displayConfig,
      colSpan,
    } = req.body;

    // Validate sourceModel
    if (!AVAILABLE_MODELS[sourceModel]) {
      return res.status(400).json({
        success: false,
        message: "Model tidak valid",
      });
    }

    // Get max position for this company
    const maxPosition = await VendorCustomWidget.max("position", {
      where: { companyInformationId: companyId },
    });

    const widget = await VendorCustomWidget.create({
      // vendorId is optional - only set if we want to filter data by specific vendor
      vendorId: null,
      companyInformationId: companyId,
      name,
      widgetType: widgetType || "counter",
      sourceModel,
      aggregationType,
      aggregationColumn,
      dateFilterType: dateFilterType || "this_month",
      dateColumn: dateColumn || "createdAt",
      chartType,
      chartGroupBy,
      listColumns,
      listLimit: listLimit || 5,
      listSortColumn,
      listSortDirection,
      additionalFilters,
      displayConfig: displayConfig || {
        icon: "bi bi-bar-chart-fill",
        color: "#769CFB",
      },
      position: (maxPosition || 0) + 1,
      colSpan: colSpan || 1,
      isActive: true,
    });

    return res.json({
      success: true,
      message: "Widget berhasil dibuat",
      data: widget,
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Update widget
export const updateWidget = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = await getCompanyIdByUser(req);

    if (!companyId) {
      return res.status(404).json({
        success: false,
        message: "Company tidak ditemukan",
      });
    }

    const widget = await VendorCustomWidget.findOne({
      where: { id, companyInformationId: companyId },
    });

    if (!widget) {
      return res.status(404).json({
        success: false,
        message: "Widget tidak ditemukan",
      });
    }

    const updateData = req.body;

    // Validate sourceModel if changed
    if (updateData.sourceModel && !AVAILABLE_MODELS[updateData.sourceModel]) {
      return res.status(400).json({
        success: false,
        message: "Model tidak valid",
      });
    }

    await widget.update(updateData);

    return res.json({
      success: true,
      message: "Widget berhasil diupdate",
      data: widget,
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Delete widget
export const deleteWidget = async (req, res) => {
  try {
    const { id } = req.params;
    const companyId = await getCompanyIdByUser(req);

    if (!companyId) {
      return res.status(404).json({
        success: false,
        message: "Company tidak ditemukan",
      });
    }

    const widget = await VendorCustomWidget.findOne({
      where: { id, companyInformationId: companyId },
    });

    if (!widget) {
      return res.status(404).json({
        success: false,
        message: "Widget tidak ditemukan",
      });
    }

    await widget.destroy();

    return res.json({
      success: true,
      message: "Widget berhasil dihapus",
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Update widget positions (bulk update for drag & drop)
export const updateWidgetPositions = async (req, res) => {
  try {
    const { positions } = req.body; // Array of { id, position }
    const companyId = await getCompanyIdByUser(req);

    if (!companyId) {
      return res.status(404).json({
        success: false,
        message: "Company tidak ditemukan",
      });
    }

    for (const pos of positions) {
      await VendorCustomWidget.update(
        { position: pos.position },
        { where: { id: pos.id, companyInformationId: companyId } },
      );
    }

    return res.json({
      success: true,
      message: "Posisi widget berhasil diupdate",
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Helper function to safely parse JSON fields that might be strings
const parseJsonField = (field) => {
  if (!field) return null;
  if (typeof field === "object") return field;
  try {
    return JSON.parse(field);
  } catch (e) {
    return null;
  }
};

// Helper function to get date range based on filter type
const getDateRange = (filterType) => {
  const now = DateTime.now().setZone("Asia/Jakarta");

  switch (filterType) {
    case "today":
      return {
        start: now.startOf("day").toJSDate(),
        end: now.endOf("day").toJSDate(),
      };
    case "this_week":
      return {
        start: now.startOf("week").toJSDate(),
        end: now.endOf("week").toJSDate(),
      };
    case "this_month":
      return {
        start: now.startOf("month").toJSDate(),
        end: now.endOf("month").toJSDate(),
      };
    case "this_year":
      return {
        start: now.startOf("year").toJSDate(),
        end: now.endOf("year").toJSDate(),
      };
    case "all":
    default:
      return null;
  }
};

// Wrapper to add debug logging to getDateRange
const getDateRangeWithDebug = (filterType) => {
  const range = getDateRange(filterType);
  return range;
};

// Helper function to get monthYear filter value based on filter type
// monthYear format is "YYYY-MM" (e.g., "2026-03")
const getMonthYearFilter = (filterType) => {
  const now = DateTime.now().setZone("Asia/Jakarta");

  switch (filterType) {
    case "today":
    case "this_week":
    case "this_month":
      return { exact: now.toFormat("yyyy-MM") };
    case "this_year":
      return { like: `${now.year}-%` };
    case "all":
    default:
      return null;
  }
};

// Execute widget query and get data
export const getWidgetData = async (req, res) => {
  try {
    const { id } = req.params;
    const { mikrotikId } = req.query;

    // Get company
    const companyId = await getCompanyIdByUser(req);
    if (!companyId) {
      return res.status(404).json({
        success: false,
        message: "Company tidak ditemukan",
      });
    }

    // Get vendor IDs based on permission
    const vendorIds = await getVendorIdsByPermission(req, mikrotikId);
    if (vendorIds.length === 0) {
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki akses ke mikrotik manapun",
      });
    }

    const widget = await VendorCustomWidget.findOne({
      where: { id, companyInformationId: companyId },
    });

    if (!widget) {
      return res.status(404).json({
        success: false,
        message: "Widget tidak ditemukan",
      });
    }

    const modelConfig = AVAILABLE_MODELS[widget.sourceModel];
    if (!modelConfig) {
      return res.status(400).json({
        success: false,
        message: "Model konfigurasi tidak valid",
      });
    }

    // Widget keuangan hanya untuk yang punya izin laporan keuangan
    if (modelConfig.isFinance && !(await hasPermission(req, "report_view"))) {
      return res.json({
        success: false,
        message: "Anda tidak memiliki akses ke data keuangan",
      });
    }

    // Handle Virtual Models (e.g. Financial Reports)
    if (modelConfig.isVirtual) {
      const virtualResult = await executeVirtualWidget(req, widget, vendorIds);
      return res.json(virtualResult);
    }

    const Model = modelConfig.model;
    let whereCondition = {};
    let include = [];

    // Filter mitra hanya untuk pemilik ISP
    if (modelConfig.ispScope && req.role === "isp") {
      whereCondition.ispId = req.userId;
    } else if (modelConfig.ispScope && req.role !== "isp") {
      return res.status(403).json({
        success: false,
        message: "Hanya pemilik ISP yang dapat mengakses data mitra",
      });
    }

    // Add vendor filter if applicable - use vendorIds array
    if (modelConfig.defaultVendorField) {
      whereCondition[modelConfig.defaultVendorField] = {
        [Op.in]: vendorIds,
      };
    } else if (modelConfig.vendorRelation) {
      const { model, field, relationName } = modelConfig.vendorRelation;
      whereCondition[`$${relationName || model.name}.${field}$`] = {
        [Op.in]: vendorIds,
      };
      include.push({
        model: model,
        as: relationName || model.name,
        attributes: [],
      });
    }

    // Special handling for Journal Detail (Catatan)
    if (widget.sourceModel === "catatan") {
      include.push({
        model: ChartOfAccount,
        as: "chart_of_account",
        attributes: ["accountName", "accountType", "accountNo"],
      });
      // The vendorRelation already handles journal_voucher, but we ensure it has proper attributes
      if (!include.find(inc => inc.as === "journal_voucher")) {
        include.push({
          model: JournalVoucher,
          as: "journal_voucher",
          attributes: ["number", "transDate"],
        });
      }
    }

    // Add additional filters first to check what user explicitly set
    const additionalFilters = parseJsonField(widget.additionalFilters);
    const userDefinedFilters = {};
    if (additionalFilters && typeof additionalFilters === "object") {
      for (const [key, value] of Object.entries(additionalFilters)) {
        if (value !== null && value !== undefined && value !== "") {
          userDefinedFilters[key] = value;
          whereCondition[key] = value;
        }
      }
    }

    // Add model default filters (e.g., status='SUCCESS' for payments)
    // For chart widgets, skip defaultFilters if user hasn't explicitly set them
    // This allows charts to show all statuses unless user filters them
    if (modelConfig.defaultFilters) {
      if (widget.widgetType === "chart") {
        // Only apply default filters that user hasn't explicitly overridden
        for (const [key, value] of Object.entries(modelConfig.defaultFilters)) {
          if (!(key in userDefinedFilters)) {
            // Skip this default filter for chart - let it show all values
            continue;
          }
        }
      } else {
        // For counter and list widgets, apply all default filters
        Object.assign(whereCondition, modelConfig.defaultFilters);
      }
    }

    // Add date filter
    if (widget.dateFilterType && widget.dateFilterType !== "all") {
      const dateCol = widget.dateColumn || "createdAt";

      if (dateCol === "monthYear") {
        // Special handling for monthYear (string format "YYYY-MM")
        const monthYearFilter = getMonthYearFilter(widget.dateFilterType);
        if (monthYearFilter) {
          if (monthYearFilter.exact) {
            whereCondition.monthYear = monthYearFilter.exact;
          } else if (monthYearFilter.like) {
            whereCondition.monthYear = { [Op.like]: monthYearFilter.like };
          }
        }
      } else {
        // Standard date column filter
        const dateRange = getDateRangeWithDebug(widget.dateFilterType);
        if (dateRange) {
          whereCondition[dateCol] = {
            [Op.between]: [dateRange.start, dateRange.end],
          };
        }
      }
    }

    let result = null;

    switch (widget.widgetType) {
      case "counter":
        result = await executeCounterWidget(
          Model,
          whereCondition,
          widget,
          include,
        );
        break;
      case "chart":
        result = await executeChartWidget(
          Model,
          whereCondition,
          widget,
          include,
          req,
        );
        break;
      case "list":
        result = await executeListWidget(
          Model,
          whereCondition,
          widget,
          include,
        );
        break;
      default:
        return res.status(400).json({
          success: false,
          message: "Tipe widget tidak valid",
        });
    }

    return res.json({
      success: true,
      data: result,
      widget: {
        id: widget.id,
        name: widget.name,
        widgetType: widget.widgetType,
        displayConfig: widget.displayConfig,
        colSpan: widget.colSpan,
      },
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

// Execute virtual widget query (for pre-calculated reports)
const executeVirtualWidget = async (req, widget, vendorIds) => {
  try {
    const filterType = widget.dateFilterType || "this_month";
    const dateRange = getDateRangeWithDebug(filterType);
    
    let start, end;
    if (filterType === "all") {
      start = "1970-01-01";
      end = "2099-12-31";
    } else {
      start = dateRange ? DateTime.fromJSDate(dateRange.start).toISODate() : DateTime.now().startOf("month").toISODate();
      end = dateRange ? DateTime.fromJSDate(dateRange.end).toISODate() : DateTime.now().endOf("month").toISODate();
    }

    console.log(`[WIDGET DEBUG] Widget: ${widget.name}, Type: ${filterType}, Start: ${start}, End: ${end}`);

    let data = {};

    // Get Profit/Loss data
    const plData = await FinanceService.getProfitLossData(start, end, vendorIds);
    if (plData && plData.summary) {
      // Mapping FinanceService result to local keys
      data.labaRugiBersih = plData.summary.labaRugiBersih || 0;
      data.totalPendapatan = plData.summary.totalPendapatan || 0;
      data.totalBeban = plData.summary.totalBeban || 0;
    }

    // Get Balance Sheet data
    const bsData = await FinanceService.getBalanceSheetData(start, end, vendorIds);
    if (bsData && bsData.summary) {
      data.totalAsset = bsData.summary.totalAsset || 0;
      data.totalLiability = bsData.summary.totalLiability || 0;
      data.totalEquity = bsData.summary.totalEquity || 0;
    }

    const value = data[widget.aggregationColumn] || 0;
    console.log(`[WIDGET DEBUG] Output Value (${widget.aggregationColumn}):`, value);

    return {
      success: true,
      data: {
        value: value,
        formattedValue: formatNumber(value, "sum", widget.aggregationColumn),
      },
      widget: {
        id: widget.id,
        name: widget.name,
        widgetType: widget.widgetType,
        displayConfig: widget.displayConfig,
        colSpan: widget.colSpan,
      },
    };
  } catch (error) {
    console.error("Error executing virtual widget:", error);
    throw error;
  }
};

// Execute counter widget query
const executeCounterWidget = async (
  Model,
  whereCondition,
  widget,
  include = [],
) => {
  let value = 0;
  const queryOptions = { where: whereCondition };
  if (include.length > 0) {
    queryOptions.include = include;
  }

  switch (widget.aggregationType) {
    case "count":
      value = await Model.count(queryOptions);
      break;
    case "sum":
      if (widget.aggregationColumn) {
        value = await Model.sum(widget.aggregationColumn, queryOptions);
      }
      break;
    case "avg":
      if (widget.aggregationColumn) {
        const result = await Model.findOne({
          ...queryOptions,
          attributes: [[fn("AVG", col(widget.aggregationColumn)), "average"]],
          raw: true,
        });
        value = result?.average || 0;
      }
      break;
  }

  return {
    value: value || 0,
    formattedValue: formatNumber(
      value || 0,
      widget.aggregationType,
      widget.aggregationColumn,
    ),
  };
};

// Chart "pelanggan per mitra/perusahaan": driven dari sisi company_information
// agar semua perusahaan milik ISP tampil (termasuk yang 0 pelanggan),
// dengan scope: role isp → semua mitra miliknya + perusahaan sendiri; vendor → perusahaan sendiri.
const executeMemberByCompanyChart = async (whereCondition, widget, req) => {
  const memberWhere = { ...whereCondition };
  delete memberWhere.vendorId;
  delete memberWhere.vendor;
  // Kecualikan akun default mitra (isMitraDefault) — bukan pelanggan asli
  memberWhere.isMitraDefault = false;

  const companyId = await getCompanyIdByUser(req);
  const companyWhere = {};
  if (req.role === "isp") {
    // Hanya mitra milik ISP — perusahaan ISP sendiri tidak ditampilkan
    companyWhere.ispId = req.userId;
  } else {
    if (!companyId) {
      return { labels: [], datasets: [], chartType: widget.chartType || "bar", isCategorical: true };
    }
    companyWhere.id = companyId;
  }

  const companies = await CompanyInformation.findAll({
    attributes: ["id", "name"],
    where: companyWhere,
    order: [["name", "ASC"]],
  });

  const counts = await Vendor.findAll({
    attributes: ["companyInformationId", [fn("COUNT", col("members.id")), "total"]],
    where: { companyInformationId: companies.map((c) => c.id) },
    include: [
      {
        model: Member,
        as: "members",
        attributes: ["id"],
        required: false,
        where: Object.keys(memberWhere).length ? memberWhere : undefined,
      },
    ],
    group: ["vendor.companyInformationId"],
    raw: true,
  });

  const countMap = {};
  for (const c of counts) countMap[c.companyInformationId] = Number(c.total) || 0;

  const color = widget.displayConfig?.color || "#769CFB";
  const rows = companies.map((c) => ({
    label: c.name || "Tanpa Nama",
    value: countMap[c.id] || 0,
  }));

  return {
    labels: rows.map((r) => r.label),
    datasets: [
      {
        label: widget.name,
        data: rows.map((r) => r.value),
        backgroundColor: color + "80",
        borderColor: color,
        borderWidth: 2,
        tension: 0.4,
        fill: true,
      },
    ],
    chartType: widget.chartType || "bar",
    isCategorical: false,
    chartGroupBy: "vendor.company_information.name",
  };
};

// Execute chart widget query
const executeChartWidget = async (
  Model,
  whereCondition,
  widget,
  include = [],
  req = null,
) => {
  const groupByColumn = widget.chartGroupBy || "createdAt";

  // Kasus khusus: pelanggan dikelompokkan per perusahaan/mitra — driven dari sisi company
  // agar perusahaan tanpa pelanggan tetap tampil (nilai 0) dan semua mitra ISP ikut.
  if (
    req &&
    widget.sourceModel === "member" &&
    groupByColumn === "vendor.company_information.name"
  ) {
    return executeMemberByCompanyChart(whereCondition, widget, req);
  }

  let groupByExpression;
  let labelExpression;

  // Check if grouping by date
  const modelConfig = AVAILABLE_MODELS[widget.sourceModel];
  // monthYear is a string column ("YYYY-MM"), not a real date — skip DATE_FORMAT
  const isDateColumn =
    modelConfig.dateColumns.includes(groupByColumn) &&
    groupByColumn !== "monthYear";

  // Check if grouping by a relation path (e.g. "vendorRegion.name", "VendorOdp.VendorMikrotik.name")
  const relationConfig = (modelConfig.columns || []).find(
    (c) => c.key === groupByColumn && c.type === "relation",
  );

  const relationInclude = [];
  if (relationConfig) {
    const built = buildRelationGrouping(groupByColumn);
    if (!built) {
      throw new Error(`Relasi pengelompokan tidak dikenal: ${groupByColumn}`);
    }
    groupByExpression = col(built.columnRef);
    labelExpression = col(built.columnRef);
    relationInclude.push(...built.include);
  } else if (isDateColumn) {
    // Group by month for date columns
    groupByExpression = fn("DATE_FORMAT", col(groupByColumn), "%Y-%m");
    labelExpression = fn("DATE_FORMAT", col(groupByColumn), "%b %Y");
  } else {
    groupByExpression = col(groupByColumn);
    labelExpression = col(groupByColumn);
  }

  const aggregationColumn = widget.aggregationColumn || "id";
  let aggregationFn;

  switch (widget.aggregationType) {
    case "sum":
      aggregationFn = fn("SUM", col(aggregationColumn));
      break;
    case "avg":
      aggregationFn = fn("AVG", col(aggregationColumn));
      break;
    case "count":
    default:
      aggregationFn = fn("COUNT", fn("DISTINCT", col(`${Model.name}.id`)));
      break;
  }

  const queryOptions = {
    where: whereCondition,
    attributes: [
      [groupByExpression, "groupKey"],
      [labelExpression, "label"],
      [aggregationFn, "value"],
    ],
    group: [groupByExpression],
    order: [[groupByExpression, "ASC"]],
    raw: true,
  };

  const allInclude = mergeIncludes(include, relationInclude);
  if (allInclude.length > 0) {
    queryOptions.include = allInclude;
  }

  let results = await Model.findAll(queryOptions);

  // Relation groups without a match → label "Tanpa <field>"
  if (relationConfig) {
    const relationLabel = relationConfig.label || "Data";
    const emptyLabel = `Tanpa ${relationLabel}`;
    results = results.map((r) => ({
      ...r,
      label: r.label === null || r.label === undefined ? emptyLabel : r.label,
      groupKey:
        r.groupKey === null || r.groupKey === undefined ? emptyLabel : r.groupKey,
    }));
  }

  // Check if this is categorical grouping (like status)
  const isCategorical = !isDateColumn;

  // Extract labels and data
  const labels = results.map((r) => {
    const rawLabel = r.label || r.groupKey;
    // Apply options mapping if available
    const columnConfig = modelConfig.columns.find(
      (c) => c.key === groupByColumn,
    );
    if (columnConfig && columnConfig.options) {
      const option = columnConfig.options.find((o) => o.value == rawLabel);
      if (option) return option.label;
    }
    return rawLabel;
  });
  const data = results.map((r) => parseFloat(r.value) || 0);

  // Send clean data without colors - frontend will handle colors
  if (isCategorical) {
    // For categorical data, try to extract colors from options
    const columnConfig = modelConfig.columns.find(
      (c) => c.key === groupByColumn,
    );
    const backgroundColors = results.map((r) => {
      const rawLabel = r.label || r.groupKey;
      if (columnConfig && columnConfig.options) {
        const option = columnConfig.options.find((o) => o.value == rawLabel);
        if (option && option.color) return option.color;
      }
      return null;
    });

    const dataset = {
      label: widget.name,
      data: data,
    };

    // Only add backgroundColor if we found colors in options
    if (backgroundColors.some((c) => c !== null)) {
      dataset.backgroundColor = backgroundColors.map((c) => c || "#9ca3af");
    }

    return {
      labels: labels,
      datasets: [dataset],
      chartType: widget.chartType || "bar",
      isCategorical: true,
      chartGroupBy: groupByColumn,
    };
  } else {
    // For time-series data
    const color = widget.displayConfig?.color || "#769CFB";
    return {
      labels: labels,
      datasets: [
        {
          label: widget.name,
          data: data,
          backgroundColor: color + "80", // Add transparency
          borderColor: color,
          borderWidth: 2,
          tension: 0.4, // Smooth curves for line charts
          fill: true,
        },
      ],
      chartType: widget.chartType || "bar",
      isCategorical: false,
    };
  }
};

// Execute list widget query
const executeListWidget = async (
  Model,
  whereCondition,
  widget,
  include = [],
) => {
  const columnsFromDb = parseJsonField(widget.listColumns);
  const columns = Array.isArray(columnsFromDb)
    ? columnsFromDb
    : ["id", "createdAt"];
  const limit = widget.listLimit || 5;
  const sortColumn = widget.listSortColumn || "createdAt";
  const sortDirection = widget.listSortDirection || "desc";

  // Kolom relasi satu level (mis. "user.name") → include + flatten
  const plainColumns = columns.filter((c) => !c.includes("."));
  const relationColumns = columns.filter((c) => c.includes("."));

  const relationIncludeMap = {};
  for (const key of relationColumns) {
    const [alias, field] = key.split(".");
    const def = RELATION_PATHS[alias];
    if (!def) continue;
    if (!relationIncludeMap[alias]) {
      relationIncludeMap[alias] = {
        model: def.model,
        as: def.as || alias,
        attributes: [field],
        required: false,
      };
    } else {
      relationIncludeMap[alias].attributes.push(field);
    }
  }
  const relationInclude = Object.values(relationIncludeMap);

  const queryOptions = {
    where: whereCondition,
    attributes: plainColumns,
    order: [[sortColumn, sortDirection.toUpperCase()]],
    limit: limit,
    raw: true,
  };

  const allInclude = [...include, ...relationInclude];
  if (allInclude.length > 0) {
    queryOptions.include = allInclude;
  }

  const queryResults = await Model.findAll(queryOptions);

  // Apply options mapping for list data
  const modelConfig = AVAILABLE_MODELS[widget.sourceModel];
  const results = queryResults.map((row) => {
    const mappedRow = { ...row };
    // Flatten kolom relasi: Sequelize raw mengembalikan "user.name" langsung;
    // fallback untuk bentuk nested { user: { name } }
    for (const key of relationColumns) {
      if (key in mappedRow) continue;
      const [alias, field] = key.split(".");
      mappedRow[key] = row[alias] ? row[alias][field] : null;
      delete mappedRow[alias];
    }
    plainColumns.forEach((colKey) => {
      const colConfig = modelConfig.columns.find((c) => c.key === colKey);
      if (colConfig && colConfig.options) {
        const option = colConfig.options.find((o) => o.value == row[colKey]);
        if (option) {
          mappedRow[colKey] = {
            label: option.label,
            color: option.color || null,
            isOption: true,
          };
        }
      }
    });
    return mappedRow;
  });

  return {
    columns: columns,
    columnMeta: columns.map((key) => {
      const colConfig = modelConfig.columns.find((c) => c.key === key);
      return {
        key,
        label: colConfig ? colConfig.label : key,
        type: colConfig ? colConfig.type : "string",
      };
    }),
    data: results,
  };
};

// Helper function to format numbers
const formatNumber = (value, aggregationType, column) => {
  if (
    column &&
    (column.includes("price") ||
      column.includes("amount") ||
      column.includes("Amount"))
  ) {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(value);
  }

  if (aggregationType === "avg") {
    return value.toFixed(2);
  }

  return new Intl.NumberFormat("id-ID").format(value);
};

// Get all widgets data at once (for dashboard load)
export const getAllWidgetsData = async (req, res) => {
  try {
    const { mikrotikId } = req.query;

    // Get company
    const companyId = await getCompanyIdByUser(req);
    if (!companyId) {
      return res.status(404).json({
        success: false,
        message: "Company tidak ditemukan",
      });
    }

    // Get vendor IDs based on permission
    const vendorIds = await getVendorIdsByPermission(req, mikrotikId);
    if (vendorIds.length === 0) {
      return res.json({
        success: false,
        message: "Anda tidak memiliki akses ke mikrotik manapun",
        data: [],
      });
    }

    const widgets = await VendorCustomWidget.findAll({
      where: {
        companyInformationId: companyId,
        isActive: true,
      },
      order: [["position", "ASC"]],
    });

    const widgetsData = [];
    const canViewFinance = await hasPermission(req, "report_view");

    for (const widget of widgets) {
      try {
        const modelConfig = AVAILABLE_MODELS[widget.sourceModel];
        if (!modelConfig) continue;
        // Widget keuangan dilewati bila tidak punya izin laporan keuangan
        if (modelConfig.isFinance && !canViewFinance) continue;

        // Handle Virtual Models
        if (modelConfig.isVirtual) {
          const virtualRes = await executeVirtualWidget(req, widget, vendorIds);
          widgetsData.push({
            ...widget.toJSON(),
            data: virtualRes.data,
            id: widget.id,
          });
          continue;
        }

        const Model = modelConfig.model;
        let whereCondition = {};
        let include = [];

        // Filter mitra hanya untuk pemilik ISP — untuk non-ISP lewati widget ini saja
        if (modelConfig.ispScope) {
          if (req.role !== "isp") continue;
          whereCondition.ispId = req.userId;
        }

        // Add vendor filter if applicable - use vendorIds array
        if (modelConfig.defaultVendorField) {
          whereCondition[modelConfig.defaultVendorField] = {
            [Op.in]: vendorIds,
          };
        } else if (modelConfig.vendorRelation) {
          const { model, field, relationName } = modelConfig.vendorRelation;
          whereCondition[`$${relationName || model.name}.${field}$`] = {
            [Op.in]: vendorIds,
          };
          include.push({
            model: model,
            as: relationName || model.name,
            attributes: [],
          });
        }

        // Add additional filters first to check what user explicitly set
        const additionalFilters = parseJsonField(widget.additionalFilters);
        const userDefinedFilters = {};
        if (additionalFilters && typeof additionalFilters === "object") {
          for (const [key, value] of Object.entries(additionalFilters)) {
            if (value !== null && value !== undefined && value !== "") {
              userDefinedFilters[key] = value;
              whereCondition[key] = value;
            }
          }
        }

        // Special handling for Journal Detail (Catatan)
        if (widget.sourceModel === "catatan") {
          include.push({
            model: ChartOfAccount,
            as: "chart_of_account",
            attributes: ["accountName", "accountType", "accountNo"],
          });
          // Check if already added by vendorRelation or logic
          if (!include.find(inc => inc.as === "journal_voucher")) {
            include.push({
              model: JournalVoucher,
              as: "journal_voucher",
              attributes: ["number", "transDate"],
            });
          }
        }
        // For chart widgets, skip defaultFilters if user hasn't explicitly set them
        // This allows charts to show all statuses unless user filters them
        if (modelConfig.defaultFilters) {
          if (widget.widgetType === "chart") {
            // Only apply default filters that user hasn't explicitly overridden
            for (const [key, value] of Object.entries(
              modelConfig.defaultFilters,
            )) {
              if (!(key in userDefinedFilters)) {
                // Skip this default filter for chart - let it show all values
                continue;
              }
            }
          } else {
            // For counter and list widgets, apply all default filters
            Object.assign(whereCondition, modelConfig.defaultFilters);
          }
        }

        if (widget.dateFilterType && widget.dateFilterType !== "all") {
          const dateCol = widget.dateColumn || "createdAt";

          if (dateCol === "monthYear") {
            // Special handling for monthYear (string format "YYYY-MM")
            const monthYearFilter = getMonthYearFilter(widget.dateFilterType);
            if (monthYearFilter) {
              if (monthYearFilter.exact) {
                whereCondition.monthYear = monthYearFilter.exact;
              } else if (monthYearFilter.like) {
                whereCondition.monthYear = { [Op.like]: monthYearFilter.like };
              }
            }
          } else {
            // Standard date column filter
            const dateRange = getDateRangeWithDebug(widget.dateFilterType);
            if (dateRange) {
              whereCondition[dateCol] = {
                [Op.between]: [dateRange.start, dateRange.end],
              };
            }
          }
        }

        let result = null;

        switch (widget.widgetType) {
          case "counter":
            result = await executeCounterWidget(
              Model,
              whereCondition,
              widget,
              include,
            );
            break;
          case "chart":
            result = await executeChartWidget(
              Model,
              whereCondition,
              widget,
              include,
              req,
            );
            break;
          case "list":
            result = await executeListWidget(
              Model,
              whereCondition,
              widget,
              include,
            );
            break;
        }

        widgetsData.push({
          id: widget.id,
          name: widget.name,
          widgetType: widget.widgetType,
          sourceModel: widget.sourceModel,
          aggregationType: widget.aggregationType,
          aggregationColumn: widget.aggregationColumn,
          dateFilterType: widget.dateFilterType,
          dateColumn: widget.dateColumn,
          chartType: widget.chartType,
          chartGroupBy: widget.chartGroupBy,
          listColumns: widget.listColumns,
          listLimit: widget.listLimit,
          listSortColumn: widget.listSortColumn,
          listSortDirection: widget.listSortDirection,
          additionalFilters: widget.additionalFilters,
          displayConfig: widget.displayConfig,
          colSpan: widget.colSpan,
          position: widget.position,
          data: result,
        });
      } catch (err) {
        widgetsData.push({
          id: widget.id,
          name: widget.name,
          widgetType: widget.widgetType,
          sourceModel: widget.sourceModel,
          aggregationType: widget.aggregationType,
          aggregationColumn: widget.aggregationColumn,
          dateFilterType: widget.dateFilterType,
          dateColumn: widget.dateColumn,
          chartType: widget.chartType,
          chartGroupBy: widget.chartGroupBy,
          listColumns: widget.listColumns,
          listLimit: widget.listLimit,
          listSortColumn: widget.listSortColumn,
          listSortDirection: widget.listSortDirection,
          additionalFilters: widget.additionalFilters,
          displayConfig: widget.displayConfig,
          colSpan: widget.colSpan,
          position: widget.position,
          data: null,
          error: "Gagal memuat data",
        });
      }
    }

    return res.json({
      success: true,
      data: widgetsData,
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

// ==================== LAYOUT WIDGET DASHBOARD (PER AKUN) ====================
// Disimpan di tabel user_dashboard_widgets (bukan localStorage).
// Sub-akun: saat dibuat layout-nya di-snapshot dari akun induk, lalu independen.
import UserDashboardWidget from "../../models/UserDashboardWidget.js";

const layoutOwnerId = (req) => req["userChildId"] || req.userId;

export const getDashboardWidgetLayout = async (req, res) => {
  try {
    const userId = layoutOwnerId(req);
    let row = await UserDashboardWidget.findOne({ where: { userId } });

    // Sub-akun/akun baru yang belum punya layout → ikut layout akun induk
    if (!row && req["userChildId"]) {
      const ownerRow = await UserDashboardWidget.findOne({ where: { userId: req.userId } });
      if (ownerRow) row = ownerRow;
    }

    let layout = [];
    if (row?.layout) {
      try {
        layout = JSON.parse(row.layout);
      } catch {
        layout = [];
      }
    }
    return res.json({ success: true, data: { layout } });
  } catch (error) {
    return res.json({ success: false, message: error.toString(), data: { layout: [] } });
  }
};

export const saveDashboardWidgetLayout = async (req, res) => {
  try {
    const userId = layoutOwnerId(req);
    const widgets = Array.isArray(req.body?.widgets) ? req.body.widgets : [];
    const layout = JSON.stringify(widgets);

    const [row, created] = await UserDashboardWidget.findOrCreate({
      where: { userId },
      defaults: { layout },
    });
    if (!created && row.layout !== layout) await row.update({ layout });

    return res.json({ success: true, message: "Layout dashboard disimpan" });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};
