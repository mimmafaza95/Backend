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
    ],
    dateColumns: ["createdAt", "updatedAt"],
    defaultVendorField: "vendorId",
  },
  history_payment: {
    model: HistoryPayment,
    label: "Riwayat Pembayaran",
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
      { key: "paymentType", label: "Tipe Pembayaran", type: "string" },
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
      {
        key: "paymentType",
        label: "Tipe Pembayaran",
        type: "select",
        options: [
          { value: "payment_subscription", label: "Pembayaran Pelanggan" },
          {
            value: "purchase_voucher_generator",
            label: "Penjualan Voucher Generator",
          },
          { value: "purchase_voucher", label: "Penjualan Voucher Online" },
          {
            value: "generate_voucher_reseller",
            label: "Penjualan Voucher Reseller",
          },
        ],
      },
    ],
  },
  voucher: {
    model: VendorVoucher,
    label: "Voucher Online",
    columns: [
      { key: "id", label: "ID", type: "number" },
      { key: "name", label: "Nama", type: "string" },
      { key: "profile", label: "Profile", type: "string" },
      { key: "price", label: "Harga", type: "number", aggregatable: true },
      { key: "duration", label: "Durasi", type: "number", aggregatable: true },
      { key: "durationUnit", label: "Satuan Durasi", type: "string" },
      { key: "createdAt", label: "Tanggal Dibuat", type: "date" },
    ],
    dateColumns: ["createdAt", "updatedAt"],
    defaultVendorField: "vendorId",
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
};

// Human-friendly labels for date columns
const DATE_COLUMN_LABELS = {
  createdAt: "Tanggal Dibuat",
  updatedAt: "Tanggal Update",
  monthYear: "Periode Bulan",
};

// Get available models for widget creation
export const getAvailableModels = async (req, res) => {
  try {
    const models = Object.entries(AVAILABLE_MODELS).map(([key, value]) => ({
      id: key,
      label: value.label,
      columns: value.columns,
      dateColumns: value.dateColumns.map((dc) => ({
        key: dc,
        label: DATE_COLUMN_LABELS[dc] || dc,
      })),
      filterOptions: value.filterOptions || [],
    }));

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

    const Model = modelConfig.model;
    let whereCondition = {};
    let include = [];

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

// Execute chart widget query
const executeChartWidget = async (
  Model,
  whereCondition,
  widget,
  include = [],
) => {
  const groupByColumn = widget.chartGroupBy || "createdAt";

  let groupByExpression;
  let labelExpression;

  // Check if grouping by date
  const modelConfig = AVAILABLE_MODELS[widget.sourceModel];
  // monthYear is a string column ("YYYY-MM"), not a real date — skip DATE_FORMAT
  const isDateColumn =
    modelConfig.dateColumns.includes(groupByColumn) &&
    groupByColumn !== "monthYear";

  if (isDateColumn) {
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
      aggregationFn = fn("COUNT", col(`${Model.name}.id`));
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

  if (include.length > 0) {
    queryOptions.include = include;
  }

  const results = await Model.findAll(queryOptions);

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

  const queryOptions = {
    where: whereCondition,
    attributes: columns,
    order: [[sortColumn, sortDirection.toUpperCase()]],
    limit: limit,
    raw: true,
  };

  if (include.length > 0) {
    queryOptions.include = include;
  }

  const queryResults = await Model.findAll(queryOptions);

  // Apply options mapping for list data
  const modelConfig = AVAILABLE_MODELS[widget.sourceModel];
  const results = queryResults.map((row) => {
    const mappedRow = { ...row };
    columns.forEach((colKey) => {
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

    for (const widget of widgets) {
      try {
        const modelConfig = AVAILABLE_MODELS[widget.sourceModel];
        if (!modelConfig) continue;

        const Model = modelConfig.model;
        let whereCondition = {};
        let include = [];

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

        // Add model default filters (e.g., status='success' for payments)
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
