import * as Sentry from "@sentry/node";
import { Op, fn, col, literal, Sequelize } from "sequelize";
import { DateTime } from "luxon";
import VendorCustomWidget from "../../models/VendorCustomWidget.js";
import Vendor from "../../models/Vendor.js";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import VendorVoucher from "../../models/VendorVoucher.js";
import VoucherGenerator from "../../models/VoucherGenerator.js";
import TaskManagement from "../../models/TaskManagement.js";

// Available models for widget configuration - whitelist for security
const AVAILABLE_MODELS = {
  member: {
    model: Member,
    label: "Pelanggan",
    columns: [
      { key: "id", label: "ID", type: "number" },
      { key: "customerCode", label: "Kode Pelanggan", type: "string" },
      { key: "username", label: "Username", type: "string" },
      { key: "profile", label: "Paket", type: "string" },
      { key: "price", label: "Harga", type: "number", aggregatable: true },
      { key: "whatsappNo", label: "No. WhatsApp", type: "string" },
      { key: "isolir", label: "Status Isolir", type: "boolean" },
      { key: "status", label: "Status", type: "number" },
      { key: "memberType", label: "Tipe Member", type: "string" },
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
      { key: "status", label: "Status", type: "string" },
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
    dateColumns: ["createdAt", "updatedAt"],
    defaultVendorField: "vendorId",
    defaultFilters: {
      status: "success", // Only count successful payments
    },
    filterOptions: [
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
    label: "Voucher",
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
  voucher_generator: {
    model: VoucherGenerator,
    label: "Voucher Generator",
    columns: [
      { key: "id", label: "ID", type: "number" },
      { key: "code", label: "Kode", type: "string" },
      { key: "status", label: "Status", type: "string" },
      { key: "usedBy", label: "Digunakan Oleh", type: "string" },
      { key: "createdAt", label: "Tanggal Dibuat", type: "date" },
      { key: "usedAt", label: "Tanggal Digunakan", type: "date" },
    ],
    dateColumns: ["createdAt", "updatedAt", "usedAt"],
    defaultVendorField: "vendorId",
  },
  task: {
    model: TaskManagement,
    label: "Manajemen Tugas",
    columns: [
      { key: "id", label: "ID", type: "number" },
      { key: "title", label: "Judul", type: "string" },
      { key: "priority", label: "Prioritas", type: "string" },
      { key: "createdAt", label: "Tanggal Dibuat", type: "date" },
      { key: "updatedAt", label: "Tanggal Update", type: "date" },
    ],
    dateColumns: ["createdAt", "updatedAt"],
    defaultVendorField: null, // Task uses taskGroupId -> companyId
    requiresJoin: true,
  },
};

// Get available models for widget creation
export const getAvailableModels = async (req, res) => {
  try {
    const models = Object.entries(AVAILABLE_MODELS).map(([key, value]) => ({
      id: key,
      label: value.label,
      columns: value.columns,
      dateColumns: value.dateColumns,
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
    const vendor = await Vendor.findOne({
      where: { userId: req.userId },
      attributes: ["id", "companyInformationId"],
    });

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    const widgets = await VendorCustomWidget.findAll({
      where: {
        companyInformationId: vendor.companyInformationId,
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
    const vendor = await Vendor.findOne({
      where: { userId: req.userId },
      attributes: ["id", "companyInformationId"],
    });

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: "Vendor tidak ditemukan",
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
      where: { companyInformationId: vendor.companyInformationId },
    });

    const widget = await VendorCustomWidget.create({
      // vendorId is optional - only set if we want to filter data by specific vendor
      vendorId: null,
      companyInformationId: vendor.companyInformationId,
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
    const vendor = await Vendor.findOne({
      where: { userId: req.userId },
      attributes: ["id", "companyInformationId"],
    });

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    const widget = await VendorCustomWidget.findOne({
      where: { id, companyInformationId: vendor.companyInformationId },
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
    const vendor = await Vendor.findOne({
      where: { userId: req.userId },
      attributes: ["id", "companyInformationId"],
    });

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    const widget = await VendorCustomWidget.findOne({
      where: { id, companyInformationId: vendor.companyInformationId },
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
    const vendor = await Vendor.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    for (const pos of positions) {
      await VendorCustomWidget.update(
        { position: pos.position },
        { where: { id: pos.id, vendorId: vendor.id } },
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
  if (range) {
    console.log(
      `[Widget Debug] Date Filter: ${filterType}, Start: ${range.start.toISOString()}, End: ${range.end.toISOString()}`,
    );
  } else {
    console.log(
      `[Widget Debug] Date Filter: ${filterType}, No range (all dates)`,
    );
  }
  return range;
};

// Execute widget query and get data
export const getWidgetData = async (req, res) => {
  try {
    const { id } = req.params;
    const vendor = await Vendor.findOne({
      where: { userId: req.userId },
      attributes: ["id", "companyInformationId"],
    });

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    const widget = await VendorCustomWidget.findOne({
      where: { id, companyInformationId: vendor.companyInformationId },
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

    // Add vendor filter if applicable
    if (modelConfig.defaultVendorField) {
      whereCondition[modelConfig.defaultVendorField] = vendor.id;
    }

    // Add model default filters (e.g., status='success' for payments)
    if (modelConfig.defaultFilters) {
      Object.assign(whereCondition, modelConfig.defaultFilters);
    }

    // Add date filter
    if (widget.dateFilterType && widget.dateFilterType !== "all") {
      const dateRange = getDateRangeWithDebug(widget.dateFilterType);
      if (dateRange) {
        whereCondition[widget.dateColumn || "createdAt"] = {
          [Op.between]: [dateRange.start, dateRange.end],
        };
      }
    }

    // Add additional filters if any
    const additionalFilters = parseJsonField(widget.additionalFilters);
    if (additionalFilters && typeof additionalFilters === "object") {
      for (const [key, value] of Object.entries(additionalFilters)) {
        if (value !== null && value !== undefined && value !== "") {
          whereCondition[key] = value;
        }
      }
    }

    let result = null;

    switch (widget.widgetType) {
      case "counter":
        result = await executeCounterWidget(Model, whereCondition, widget);
        break;
      case "chart":
        result = await executeChartWidget(Model, whereCondition, widget);
        break;
      case "list":
        result = await executeListWidget(Model, whereCondition, widget);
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
const executeCounterWidget = async (Model, whereCondition, widget) => {
  let value = 0;

  // Debug log
  console.log(
    `[Widget Debug] Model: ${widget.sourceModel}, Aggregation: ${widget.aggregationType}`,
  );
  console.log(
    `[Widget Debug] Where Condition:`,
    JSON.stringify(whereCondition, null, 2),
  );

  switch (widget.aggregationType) {
    case "count":
      value = await Model.count({ where: whereCondition });
      console.log(`[Widget Debug] Count Result: ${value}`);
      break;
    case "sum":
      if (widget.aggregationColumn) {
        value = await Model.sum(widget.aggregationColumn, {
          where: whereCondition,
        });
      }
      break;
    case "avg":
      if (widget.aggregationColumn) {
        const result = await Model.findOne({
          where: whereCondition,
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
const executeChartWidget = async (Model, whereCondition, widget) => {
  const groupByColumn = widget.chartGroupBy || "createdAt";

  let groupByExpression;
  let labelExpression;

  // Check if grouping by date
  const modelConfig = AVAILABLE_MODELS[widget.sourceModel];
  const isDateColumn = modelConfig.dateColumns.includes(groupByColumn);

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
      aggregationFn = fn("COUNT", col("id"));
      break;
  }

  const results = await Model.findAll({
    where: whereCondition,
    attributes: [
      [groupByExpression, "groupKey"],
      [labelExpression, "label"],
      [aggregationFn, "value"],
    ],
    group: [groupByExpression],
    order: [[groupByExpression, "ASC"]],
    raw: true,
  });

  return {
    labels: results.map((r) => r.label || r.groupKey),
    datasets: [
      {
        label: widget.name,
        data: results.map((r) => parseFloat(r.value) || 0),
        backgroundColor: widget.displayConfig?.color || "#769CFB",
        borderColor: widget.displayConfig?.color || "#769CFB",
      },
    ],
    chartType: widget.chartType || "bar",
  };
};

// Execute list widget query
const executeListWidget = async (Model, whereCondition, widget) => {
  const columnsFromDb = parseJsonField(widget.listColumns);
  const columns = Array.isArray(columnsFromDb)
    ? columnsFromDb
    : ["id", "createdAt"];
  const limit = widget.listLimit || 5;
  const sortColumn = widget.listSortColumn || "createdAt";
  const sortDirection = widget.listSortDirection || "desc";

  const results = await Model.findAll({
    where: whereCondition,
    attributes: columns,
    order: [[sortColumn, sortDirection.toUpperCase()]],
    limit: limit,
    raw: true,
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
    const vendor = await Vendor.findOne({
      where: { userId: req.userId },
      attributes: ["id", "companyInformationId"],
    });

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: "Vendor tidak ditemukan",
      });
    }

    const widgets = await VendorCustomWidget.findAll({
      where: {
        companyInformationId: vendor.companyInformationId,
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

        if (modelConfig.defaultVendorField) {
          whereCondition[modelConfig.defaultVendorField] = vendor.id;
        }

        // Add model default filters (e.g., status='success' for payments)
        if (modelConfig.defaultFilters) {
          Object.assign(whereCondition, modelConfig.defaultFilters);
        }

        if (widget.dateFilterType && widget.dateFilterType !== "all") {
          const dateRange = getDateRangeWithDebug(widget.dateFilterType);
          if (dateRange) {
            whereCondition[widget.dateColumn || "createdAt"] = {
              [Op.between]: [dateRange.start, dateRange.end],
            };
          }
        }

        const additionalFilters = parseJsonField(widget.additionalFilters);
        if (additionalFilters && typeof additionalFilters === "object") {
          for (const [key, value] of Object.entries(additionalFilters)) {
            if (value !== null && value !== undefined && value !== "") {
              whereCondition[key] = value;
            }
          }
        }

        let result = null;

        switch (widget.widgetType) {
          case "counter":
            result = await executeCounterWidget(Model, whereCondition, widget);
            break;
          case "chart":
            result = await executeChartWidget(Model, whereCondition, widget);
            break;
          case "list":
            result = await executeListWidget(Model, whereCondition, widget);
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
        console.error(`Error fetching data for widget ${widget.id}:`, err);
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
