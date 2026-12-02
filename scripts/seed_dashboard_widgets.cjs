/* Seed banyak custom widget via API — berbagai tipe/model/filter/periode */
require("dotenv").config();
const jwt = require("jsonwebtoken");

const TOKEN = jwt.sign(
  { userId: 16693, email: "admin@industriquality.id", role: "isp" },
  process.env.ACCESS_TOKEN_SECRET,
  { expiresIn: "30m" },
);

const BASE = "http://localhost:5001/isp/custom_widget/create";

const baseForm = {
  aggregationType: "count",
  aggregationColumn: "",
  dateFilterType: "all",
  dateColumn: "createdAt",
  chartType: "bar",
  chartGroupBy: "",
  listColumns: [],
  listLimit: 5,
  listSortColumn: "createdAt",
  listSortDirection: "desc",
  additionalFilters: {},
  displayConfig: { icon: "bar-chart-3", color: "#769CFB" },
  colSpan: 1,
};

const widgets = [
  // ===== COUNTER =====
  { name: "Total Pelanggan", widgetType: "counter", sourceModel: "member", aggregationType: "count", dateFilterType: "all", displayConfig: { icon: "users", color: "#3b82f6" } },
  { name: "Pelanggan Aktif", widgetType: "counter", sourceModel: "member", aggregationType: "count", additionalFilters: { status: 1 }, dateFilterType: "all", displayConfig: { icon: "user-check", color: "#10b981" } },
  { name: "Pelanggan Terisolir", widgetType: "counter", sourceModel: "member", aggregationType: "count", additionalFilters: { isolir: true }, dateFilterType: "all", displayConfig: { icon: "user-x", color: "#ef4444" } },
  { name: "Pelanggan Baru Bulan Ini", widgetType: "counter", sourceModel: "member", aggregationType: "count", dateFilterType: "this_month", displayConfig: { icon: "user-plus", color: "#8b5cf6" } },
  { name: "Pendapatan Bulan Ini", widgetType: "counter", sourceModel: "history_payment", aggregationType: "sum", aggregationColumn: "totalAmount", additionalFilters: { status: "SUCCESS" }, dateFilterType: "this_month", displayConfig: { icon: "wallet", color: "#10b981" } },
  { name: "Pendapatan Hari Ini", widgetType: "counter", sourceModel: "history_payment", aggregationType: "sum", aggregationColumn: "totalAmount", additionalFilters: { status: "SUCCESS" }, dateFilterType: "today", displayConfig: { icon: "banknote", color: "#14b8a6" } },
  { name: "Pendapatan Minggu Ini", widgetType: "counter", sourceModel: "history_payment", aggregationType: "sum", aggregationColumn: "totalAmount", additionalFilters: { status: "SUCCESS" }, dateFilterType: "this_week", displayConfig: { icon: "trending-up", color: "#22c55e" } },
  { name: "Pendapatan Tahun Ini", widgetType: "counter", sourceModel: "history_payment", aggregationType: "sum", aggregationColumn: "totalAmount", additionalFilters: { status: "SUCCESS" }, dateFilterType: "this_year", displayConfig: { icon: "landmark", color: "#0ea5e9" } },
  { name: "Total Pendapatan", widgetType: "counter", sourceModel: "history_payment", aggregationType: "sum", aggregationColumn: "totalAmount", additionalFilters: { status: "SUCCESS" }, dateFilterType: "all", displayConfig: { icon: "circle-dollar-sign", color: "#059669" } },
  { name: "Rata-rata Harga Pelanggan", widgetType: "counter", sourceModel: "member", aggregationType: "avg", aggregationColumn: "price", dateFilterType: "all", displayConfig: { icon: "calculator", color: "#f59e0b" } },
  { name: "Pembayaran Pending", widgetType: "counter", sourceModel: "history_payment", aggregationType: "count", additionalFilters: { status: "PENDING" }, dateFilterType: "all", displayConfig: { icon: "clock", color: "#f59e0b" } },
  { name: "Pembayaran Gagal Bulan Ini", widgetType: "counter", sourceModel: "history_payment", aggregationType: "count", additionalFilters: { status: "FAILED" }, dateFilterType: "this_month", displayConfig: { icon: "x-circle", color: "#ef4444" } },
  { name: "Total Tugas", widgetType: "counter", sourceModel: "task", aggregationType: "count", dateFilterType: "all", displayConfig: { icon: "clipboard-list", color: "#6366f1" } },
  { name: "Tugas Prioritas Tinggi", widgetType: "counter", sourceModel: "task", aggregationType: "count", additionalFilters: { priority: "Tinggi" }, dateFilterType: "all", displayConfig: { icon: "alert-triangle", color: "#ef4444" } },
  { name: "Penagihan Tertagih", widgetType: "counter", sourceModel: "collector_collection", aggregationType: "sum", aggregationColumn: "amount", additionalFilters: { status: 1 }, dateFilterType: "all", displayConfig: { icon: "hand-coins", color: "#f97316" } },
  { name: "Laba/Rugi Bersih Bulan Ini", widgetType: "counter", sourceModel: "financial_summary", aggregationType: "sum", aggregationColumn: "labaRugiBersih", dateFilterType: "this_month", displayConfig: { icon: "scale", color: "#8b5cf6" } },
  { name: "Total Aset", widgetType: "counter", sourceModel: "financial_summary", aggregationType: "sum", aggregationColumn: "totalAsset", dateFilterType: "all", displayConfig: { icon: "building", color: "#64748b" } },
  { name: "PPPoE Aktif", widgetType: "counter", sourceModel: "member", aggregationType: "count", additionalFilters: { status: 1, memberType: "ppoe" }, dateFilterType: "all", displayConfig: { icon: "ethernet-port", color: "#0891b2" } },
  { name: "Hotspot Aktif", widgetType: "counter", sourceModel: "member", aggregationType: "count", additionalFilters: { status: 1, memberType: "hotspot" }, dateFilterType: "all", displayConfig: { icon: "wifi", color: "#d946ef" } },

  // ===== CHART =====
  { name: "Pendapatan per Bulan", widgetType: "chart", sourceModel: "history_payment", aggregationType: "sum", aggregationColumn: "totalAmount", additionalFilters: { status: "SUCCESS" }, dateFilterType: "all", dateColumn: "monthYear", chartType: "line", chartGroupBy: "monthYear", colSpan: 2, displayConfig: { icon: "line-chart", color: "#769CFB" } },
  { name: "Status Pembayaran", widgetType: "chart", sourceModel: "history_payment", aggregationType: "count", dateFilterType: "this_year", chartType: "doughnut", chartGroupBy: "status", colSpan: 2, displayConfig: { icon: "pie-chart", color: "#10b981" } },
  { name: "Pelanggan per Servis", widgetType: "chart", sourceModel: "member", aggregationType: "count", dateFilterType: "all", chartType: "doughnut", chartGroupBy: "memberType", colSpan: 2, displayConfig: { icon: "network", color: "#8b5cf6" } },
  { name: "Pelanggan per Wilayah", widgetType: "chart", sourceModel: "member", aggregationType: "count", dateFilterType: "all", chartType: "bar", chartGroupBy: "vendorRegion", colSpan: 2, displayConfig: { icon: "map-pin", color: "#8b5cf6" } },
  { name: "Pelanggan Aktif per Wilayah", widgetType: "chart", sourceModel: "member", aggregationType: "count", additionalFilters: { status: 1 }, dateFilterType: "all", chartType: "doughnut", chartGroupBy: "vendorRegion", colSpan: 2, displayConfig: { icon: "map", color: "#0ea5e9" } },
  { name: "Tugas per Prioritas", widgetType: "chart", sourceModel: "task", aggregationType: "count", dateFilterType: "all", chartType: "bar", chartGroupBy: "priority", colSpan: 2, displayConfig: { icon: "bar-chart", color: "#f59e0b" } },
  { name: "Pendaftaran per Bulan", widgetType: "chart", sourceModel: "member", aggregationType: "count", dateFilterType: "all", chartType: "bar", chartGroupBy: "createdAt", colSpan: 2, displayConfig: { icon: "calendar", color: "#3b82f6" } },
  { name: "Metode Pembayaran", widgetType: "chart", sourceModel: "history_payment", aggregationType: "count", dateFilterType: "this_year", chartType: "pie", chartGroupBy: "paymentMethod", colSpan: 2, displayConfig: { icon: "credit-card", color: "#14b8a6" } },
  { name: "Penagihan per Status", widgetType: "chart", sourceModel: "collector_collection", aggregationType: "sum", aggregationColumn: "amount", dateFilterType: "all", chartType: "bar", chartGroupBy: "status", colSpan: 2, displayConfig: { icon: "bar-chart-3", color: "#f97316" } },
  { name: "Pendapatan per Bulan (All Status)", widgetType: "chart", sourceModel: "history_payment", aggregationType: "sum", aggregationColumn: "totalAmount", dateFilterType: "this_year", chartType: "bar", chartGroupBy: "monthYear", colSpan: 3, displayConfig: { icon: "area-chart", color: "#22c55e" } },

  // ===== LIST =====
  { name: "Pelanggan Terbaru", widgetType: "list", sourceModel: "member", dateFilterType: "all", listColumns: ["customerCode", "username", "profile", "price", "status", "createdAt"], listLimit: 5, listSortColumn: "createdAt", listSortDirection: "desc", colSpan: 2, displayConfig: { icon: "list", color: "#3b82f6" } },
  { name: "Transaksi Terbaru", widgetType: "list", sourceModel: "history_payment", dateFilterType: "all", listColumns: ["invoiceId", "name", "totalAmount", "paymentMethod", "status", "createdAt"], listLimit: 5, listSortColumn: "createdAt", listSortDirection: "desc", colSpan: 2, displayConfig: { icon: "receipt", color: "#10b981" } },
  { name: "Tugas Terbaru", widgetType: "list", sourceModel: "task", dateFilterType: "all", listColumns: ["title", "priority", "createdAt"], listLimit: 5, listSortColumn: "createdAt", listSortDirection: "desc", colSpan: 2, displayConfig: { icon: "clipboard-list", color: "#6366f1" } },
  { name: "Penagihan Terbaru", widgetType: "list", sourceModel: "collector_collection", dateFilterType: "all", listColumns: ["amount", "status", "createdAt"], listLimit: 5, listSortColumn: "createdAt", listSortDirection: "desc", colSpan: 2, displayConfig: { icon: "hand-coins", color: "#f97316" } },
  { name: "Pelanggan PPPoE", widgetType: "list", sourceModel: "member", additionalFilters: { memberType: "ppoe" }, dateFilterType: "all", listColumns: ["customerCode", "username", "profile", "price", "createdAt"], listLimit: 8, listSortColumn: "createdAt", listSortDirection: "desc", colSpan: 3, displayConfig: { icon: "ethernet-port", color: "#0891b2" } },
];

(async () => {
  let ok = 0;
  let fail = 0;
  for (const w of widgets) {
    try {
      const res = await fetch(BASE, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TOKEN}`,
        },
        body: JSON.stringify({ ...baseForm, ...w }),
      });
      const json = await res.json();
      if (json.success) {
        ok++;
        console.log(`OK  [${json.data.id}] ${w.name}`);
      } else {
        fail++;
        console.log(`FAIL ${w.name}: ${json.message}`);
      }
    } catch (e) {
      fail++;
      console.log(`ERR ${w.name}: ${e.message}`);
    }
  }
  console.log(`\nSelesai: ${ok} berhasil, ${fail} gagal`);
})();
