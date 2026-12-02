import { Op, fn, col, literal } from "sequelize";
import { DateTime } from "luxon";
import Member from "../../models/Member.js";
import MemberBandwidthLog from "../../models/MemberBandwidthLog.js";
import MemberBandwidthLogDaily from "../../models/MemberBandwidthLogDaily.js";
import MemberBandwidthLogMonthly from "../../models/MemberBandwidthLogMonthly.js";
import MemberAlertLog from "../../models/MemberAlertLog.js";
import VendorPackage from "../../models/VendorPackage.js";
import Users from "../../models/Users.js";
import MemberAlertConfig from "../../models/MemberAlertConfig.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Vendor from "../../models/Vendor.js";
import UserPermissions from "../../models/UserPermissions.js";

// Helper function untuk mendapatkan model bandwidth berdasarkan parameter 'last'
const getBandwidthModel = (last) => {
  switch (last) {
    case "last_week":
    case "14_day":
    case "last_month":
      return MemberBandwidthLogDaily;
    case "last_year":
      return MemberBandwidthLogMonthly;
    default:
      // last_day tetap pakai MemberBandwidthLog
      return MemberBandwidthLog;
  }
};

// Helper function untuk mendapatkan table alias berdasarkan parameter 'last'
const getBandwidthTableAlias = (last) => {
  switch (last) {
    case "last_week":
    case "14_day":
    case "last_month":
      return "member_bandwidth_log_daily";
    case "last_year":
      return "member_bandwidth_log_monthly";
    default:
      return "member_bandwidth_log";
  }
};

// Resolve company ids. scope=mitra -> HANYA mitra (tanpa company ISP sendiri)
// — halaman mitra = agregat mitra saja; selain itu = company sendiri.
const resolveScopeCompanyIds = async (req, userId) => {
  if (req.query.scope === "mitra") {
    const mitras = await CompanyInformation.findAll({
      where: { ispId: userId },
      attributes: ["id"],
      raw: true,
    });
    return mitras.map((m) => m.id);
  }
  const own = await CompanyInformation.findOne({
    where: { userId },
    attributes: ["id"],
    raw: true,
  });
  return own ? [own.id] : [];
};

// Shared Context Loader
const getDashboardContext = async (req) => {
  const userId = req.userId;
  const { mikrotikId = null, last = "last_day" } = req.query;

  const company = await CompanyInformation.findOne({ where: { userId } });
  if (!company) throw new Error("Company not found");

  const scopeCompanyIds = await resolveScopeCompanyIds(req, userId);
  const isMitraScope = req.query.scope === "mitra";

  let whereVendor = {
    companyInformationId: { [Op.in]: scopeCompanyIds },
  };

  const getUserPermission = await UserPermissions.findOne({
    where: {
      userId: req?.["userChildId"] || req.userId,
    },
  });

  if (getUserPermission?.mikrotikAccessList && !isMitraScope) {
    whereVendor.vendorMikrotikId = {
      [Op.in]: getUserPermission.mikrotikAccessList
        .split(",")
        .map((item) => Number(item)),
    };
  }

  if (mikrotikId) {
    whereVendor.vendorMikrotikId = mikrotikId;
  }

  const vendor = await Vendor.findAll({
    where: whereVendor,
    attributes: ["id", "vendorMikrotikId"],
  });

  if (!vendor.length) throw new Error("Vendor not found");

  const vendorIds = vendor.map((item) => item.id);
  const memberWhere = { vendorId: { [Op.in]: vendorIds } };

  const memberIncludeForLog = [
    {
      model: Member,
      attributes: [],
      where: memberWhere,
      required: true,
    },
  ];

  const BandwidthModel = getBandwidthModel(last);
  const tableAlias = getBandwidthTableAlias(last);

  return {
    company,
    scopeCompanyIds,
    vendorIds,
    memberWhere,
    memberIncludeForLog,
    sinceDate: resolveDateRange(last),
    last, // Return 'last' param for query logic
    mikrotikId, // Return mikrotikId
    BandwidthModel, // Model bandwidth yang sesuai
    tableAlias, // Table alias untuk query
  };
};

export const getDashboardSummary = async (req, res) => {
  try {
    const {
      sinceDate,
      memberWhere,
      memberIncludeForLog,
      BandwidthModel,
      tableAlias,
    } = await getDashboardContext(req);

    const [trafficStats, totalMember, activeMember, criticalAlerts] =
      await Promise.all([
        // 1. Combined Traffic Stats (Total + Avg/Max Rates)
        BandwidthModel.findOne({
          attributes: [
            [fn("SUM", literal("usageRx + usageTx")), "totalBytes"],
            [fn("AVG", col(`${tableAlias}.rateRx`)), "avgRateRx"],
            [fn("AVG", col(`${tableAlias}.rateTx`)), "avgRateTx"],
            [fn("MAX", col(`${tableAlias}.rateRx`)), "maxRateRx"],
            [fn("MAX", col(`${tableAlias}.rateTx`)), "maxRateTx"],
          ],
          where: { createdAt: { [Op.gte]: sinceDate } },
          include: memberIncludeForLog,
          raw: true,
        }),

        // 2. Total Members
        Member.count({ where: memberWhere }),

        // 3. Active Members
        Member.count({ where: { ...memberWhere, isConnected: true } }),

        // 4. Critical Alerts
        MemberAlertLog.count({
          include: [
            {
              model: MemberAlertConfig,
              attributes: [],
              where: { severity: "critical" },
              required: true,
            },
            {
              model: Member,
              attributes: [],
              where: memberWhere,
              required: true,
            },
          ],
          where: { status: { [Op.in]: ["triggered", "sent"] } },
        }),
      ]);

    // Process Results
    const totalBandwidthBytes = Number(trafficStats?.totalBytes || 0);

    // Helper function untuk format bandwidth
    const formatBandwidth = (bps) => {
      if (bps >= 1048576) {
        // >= 1 Mbps
        return { value: (bps / 1048576).toFixed(2), unit: "Mbps" };
      } else if (bps >= 1024) {
        // >= 1 Kbps
        return { value: (bps / 1024).toFixed(2), unit: "Kbps" };
      } else {
        return { value: bps.toFixed(0), unit: "bps" };
      }
    };

    const avgRateRxBps = Number(trafficStats?.avgRateRx || 0); // Rx = user upload
    const avgRateTxBps = Number(trafficStats?.avgRateTx || 0); // Tx = user download
    const maxRateRxBps = Number(trafficStats?.maxRateRx || 0);
    const maxRateTxBps = Number(trafficStats?.maxRateTx || 0);
    const totalAvgBps = avgRateRxBps + avgRateTxBps;

    // Format untuk display (Rx = upload, Tx = download dari perspektif user)
    const avgDownload = formatBandwidth(avgRateTxBps); // Tx = download
    const avgUpload = formatBandwidth(avgRateRxBps); // Rx = upload
    const avgBandwidth = formatBandwidth(totalAvgBps);
    const maxDownload = formatBandwidth(maxRateTxBps); // Tx = download
    const maxUpload = formatBandwidth(maxRateRxBps); // Rx = upload

    // Konversi ke Mbps untuk backward compatibility
    const avgDownloadMbps = (avgRateTxBps / 1048576).toFixed(2); // Tx = download
    const avgUploadMbps = (avgRateRxBps / 1048576).toFixed(2); // Rx = upload
    const avgBandwidthMbps = (totalAvgBps / 1048576).toFixed(2);

    // Halaman mitra: "aktif" = mitra yang punya minimal 1 pelanggan dengan
    // sesi terhubung di MikroTik (Member.isConnected), total = jumlah mitra.
    let sessionActive = { active: activeMember, total: totalMember };
    if (req.query.scope === "mitra") {
      const mitraCompanies = await CompanyInformation.findAll({
        where: { ispId: req.userId },
        attributes: ["userId"],
        raw: true,
      });
      const mitraUserIds = [
        ...new Set(mitraCompanies.map((c) => c.userId).filter(Boolean)),
      ];

      let activeMitra = 0;
      if (mitraUserIds.length) {
        const mitraVendors = await Vendor.findAll({
          where: { userId: { [Op.in]: mitraUserIds } },
          attributes: ["id", "userId"],
          raw: true,
        });
        const vendorUserMap = new Map(
          mitraVendors.map((v) => [v.id, v.userId]),
        );
        const vendorIds = [...vendorUserMap.keys()];
        const connectedVendorRows = vendorIds.length
          ? await Member.findAll({
              attributes: ["vendorId"],
              where: {
                isConnected: true,
                vendorId: { [Op.in]: vendorIds },
              },
              group: ["vendorId"],
              raw: true,
            })
          : [];
        const activeUserIds = new Set(
          connectedVendorRows.map((r) => vendorUserMap.get(r.vendorId)),
        );
        activeMitra = activeUserIds.size;
      }

      sessionActive = { active: activeMitra, total: mitraUserIds.length };
    }

    return res.json({
      success: true,
      data: {
        totalBandwidth: totalBandwidthBytes,
        sessionActive,
        // Backward compatible (always in Mbps)
        avgBandwidthMbps: Number(avgBandwidthMbps),
        avgDownloadMbps: Number(avgDownloadMbps),
        avgUploadMbps: Number(avgUploadMbps),
        // New format with auto unit (Mbps/Kbps/bps)
        avgDownload,
        avgUpload,
        avgBandwidth,
        maxDownload,
        maxUpload,
        criticalAlerts,
      },
    });
  } catch (error) {
    console.error("getDashboardSummary error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getDashboardCharts = async (req, res) => {
  try {
    const {
      scopeCompanyIds,
      memberWhere,
      memberIncludeForLog,
      sinceDate,
      last,
      BandwidthModel,
      tableAlias,
    } = await getDashboardContext(req);

    const { attributes, group, order, realtimeStart } = getTrafficQueryParams(
      last,
      tableAlias,
    );

    const [trafficRaw, packageDistributionRaw] = await Promise.all([
      // 1. Raw Traffic Data for Chart
      BandwidthModel.findAll({
        attributes,
        where: { createdAt: { [Op.gte]: sinceDate } },
        include: memberIncludeForLog,
        group,
        order,
        raw: true,
      }),

      // 2. Package Distribution — paket & member ikut scope
      // (scope=mitra: hanya milik mitra; scope=customer: hanya milik sendiri)
      VendorPackage.findAll({
        attributes: ["id", "name", [fn("COUNT", col("members.id")), "total"]],
        include: [
          {
            model: Member,
            attributes: [],
            required: false,
            where: memberWhere,
          },
        ],
        where: {
          companyInformationId: { [Op.in]: scopeCompanyIds },
          type: "monthly",
        },
        group: ["vendor_package.id"],
        raw: true,
      }),
    ]);

    const trafficAggregate = await buildTrafficAggregate(
      trafficRaw,
      last,
      realtimeStart,
      memberIncludeForLog,
      BandwidthModel,
    );

    const totalMemberCount = packageDistributionRaw.reduce(
      (sum, item) => sum + Number(item.total || 0),
      0,
    );
    const packageDistribution = packageDistributionRaw.map((item) => ({
      name: item.name || "Lainnya",
      value: Number(item.total || 0),
      percentage:
        totalMemberCount > 0
          ? ((item.total / totalMemberCount) * 100).toFixed(2)
          : 0,
    }));

    return res.json({
      success: true,
      data: {
        trafficAggregate,
        packageDistribution,
      },
    });
  } catch (error) {
    console.error("getDashboardCharts error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getTrafficQueryParams = (last, tableAlias = "member_bandwidth_log") => {
  let attributes = [],
    group = [],
    order = [],
    realtimeStart = null;

  if (last === "last_week" || last === "14_day") {
    // 7 atau 14 hari terakhir dengan nama hari/tanggal
    const daysBack = last === "last_week" ? 6 : 13;
    const sinceDate = DateTime.now()
      .minus({ days: daysBack })
      .startOf("day")
      .toJSDate();
    attributes = [
      [fn("DATE", col(`${tableAlias}.createdAt`)), "dateKey"],
      [fn("SUM", col("usageTx")), "download"], // Tx = user download
      [fn("SUM", col("usageRx")), "upload"], // Rx = user upload
    ];
    group = [literal("dateKey")];
    order = [[literal("dateKey"), "ASC"]];
    realtimeStart = sinceDate;
  } else if (last === "last_month") {
    // Tanggal 1 sampai akhir bulan ini dari MemberBandwidthLogDaily
    const startOfMonth = DateTime.now().startOf("month").toJSDate();
    attributes = [
      [fn("DATE", col(`${tableAlias}.createdAt`)), "dateKey"],
      [fn("SUM", col("usageTx")), "download"], // Tx = user download
      [fn("SUM", col("usageRx")), "upload"], // Rx = user upload
    ];
    group = [literal("dateKey")];
    order = [[literal("dateKey"), "ASC"]];
    realtimeStart = startOfMonth;
  } else if (last === "last_year") {
    // List bulan dari MemberBandwidthLogMonthly (12 bulan terakhir)
    const startOfYear = DateTime.now()
      .minus({ months: 11 })
      .startOf("month")
      .toJSDate();
    attributes = [
      [fn("DATE_FORMAT", col(`${tableAlias}.createdAt`), "%Y-%m"), "monthKey"],
      [fn("SUM", col("usageTx")), "download"], // Tx = user download
      [fn("SUM", col("usageRx")), "upload"], // Rx = user upload
    ];
    group = [literal("monthKey")];
    order = [[literal("monthKey"), "ASC"]];
    realtimeStart = startOfYear;
  } else {
    // last_day: 24 jam terakhir per jam
    const sinceDate = DateTime.now().minus({ days: 1 }).toJSDate();
    attributes = [
      [fn("DATE_FORMAT", col(`${tableAlias}.createdAt`), "%H:00"), "label"],
      [fn("SUM", col("usageTx")), "download"], // Tx = user download
      [fn("SUM", col("usageRx")), "upload"], // Rx = user upload
    ];
    group = [literal("label")];
    order = [[literal("label"), "ASC"]];
    realtimeStart = DateTime.now().startOf("hour").toJSDate();
  }

  return { attributes, group, order, realtimeStart };
};

const buildTrafficAggregate = async (
  trafficRaw,
  last,
  realtimeStart,
  memberIncludeForLog,
  BandwidthModel = MemberBandwidthLog,
) => {
  if (last === "last_week" || last === "14_day") {
    // 7 atau 14 hari terakhir
    const daysBack = last === "last_week" ? 6 : 13;
    const days = [];
    for (let i = daysBack; i >= 0; i--) {
      const d = DateTime.now().minus({ days: i });
      days.push({
        dateKey: d.toFormat("yyyy-LL-dd"),
        label:
          last === "last_week"
            ? d.setLocale("id").toFormat("cccc")
            : d.toFormat("dd/LL"),
        download: 0,
        upload: 0,
      });
    }

    for (const row of trafficRaw) {
      if (!row.dateKey) continue;
      const dateKey = DateTime.fromJSDate(new Date(row.dateKey)).toFormat(
        "yyyy-LL-dd",
      );
      const idx = days.findIndex((d) => d.dateKey === dateKey);
      if (idx !== -1) {
        days[idx].download = Number(row.download || 0);
        days[idx].upload = Number(row.upload || 0);
      }
    }

    return days.map((d) => ({
      label: d.label,
      download: d.download,
      upload: d.upload,
    }));
  } else if (last === "last_month") {
    // Tanggal 1 sampai akhir bulan ini
    const now = DateTime.now();
    const daysInMonth = now.daysInMonth;
    const days = [];

    for (let i = 1; i <= daysInMonth; i++) {
      const d = now.set({ day: i });
      days.push({
        dateKey: d.toFormat("yyyy-LL-dd"),
        label: d.toFormat("d"), // Hanya tanggal
        download: 0,
        upload: 0,
      });
    }

    for (const row of trafficRaw) {
      if (!row.dateKey) continue;
      const dateKey = DateTime.fromJSDate(new Date(row.dateKey)).toFormat(
        "yyyy-LL-dd",
      );
      const idx = days.findIndex((d) => d.dateKey === dateKey);
      if (idx !== -1) {
        days[idx].download = Number(row.download || 0);
        days[idx].upload = Number(row.upload || 0);
      }
    }

    return days.map((d) => ({
      label: d.label,
      download: d.download,
      upload: d.upload,
    }));
  } else if (last === "last_year") {
    // 12 bulan terakhir
    const months = [];
    for (let i = 11; i >= 0; i--) {
      const d = DateTime.now().minus({ months: i });
      months.push({
        monthKey: d.toFormat("yyyy-LL"),
        label: d.setLocale("id").toFormat("LLL yyyy"), // Format: Jan 2026
        download: 0,
        upload: 0,
      });
    }

    for (const row of trafficRaw) {
      if (!row.monthKey) continue;
      const idx = months.findIndex((m) => m.monthKey === row.monthKey);
      if (idx !== -1) {
        months[idx].download = Number(row.download || 0);
        months[idx].upload = Number(row.upload || 0);
      }
    }

    return months.map((m) => ({
      label: m.label,
      download: m.download,
      upload: m.upload,
    }));
  } else {
    // Generate last 24 hours in chronological order based on current time
    const now = DateTime.now();
    const currentHour = now.hour;
    const hours = [];

    // Start from (currentHour + 1) of yesterday, go through 24 hours
    // Example: if now is 05:38, start from 06:00 yesterday to 05:00 today
    for (let i = 1; i <= 24; i++) {
      const dt = now.minus({ hours: 24 - i });
      const hourLabel = dt.hour.toString().padStart(2, "0") + ":00";
      hours.push({
        label: hourLabel,
        download: 0,
        upload: 0,
      });
    }

    // Fill in actual data from database
    for (const row of trafficRaw) {
      if (!row.label) continue;
      const idx = hours.findIndex((h) => h.label === row.label);
      if (idx !== -1) {
        hours[idx].download = Number(row.download || 0);
        hours[idx].upload = Number(row.upload || 0);
      }
    }

    const realtime = await BandwidthModel.findOne({
      attributes: [
        [fn("SUM", col("usageTx")), "download"], // Tx = user download
        [fn("SUM", col("usageRx")), "upload"], // Rx = user upload
      ],
      where: { createdAt: { [Op.gte]: realtimeStart } },
      include: memberIncludeForLog,
      raw: true,
    });

    hours.push({
      label: "Sekarang",
      download: Number(realtime?.download || 0),
      upload: Number(realtime?.upload || 0),
    });

    return hours;
  }
};

const resolveDateRange = (last) => {
  const now = DateTime.now();

  switch (last) {
    case "last_day":
      return now.minus({ days: 1 }).toJSDate();

    case "last_week":
      return now.minus({ days: 7 }).toJSDate();

    case "last_month":
      // Dari tanggal 1 bulan ini
      return now.startOf("month").toJSDate();

    case "last_year":
      // 12 bulan terakhir
      return now.minus({ months: 11 }).startOf("month").toJSDate();

    case "14_day":
      return now.minus({ days: 14 }).toJSDate();

    default:
      return now.minus({ days: 1 }).toJSDate(); // default 24 jam
  }
};

export const getTopMemberUsage = async (req, res) => {
  try {
    const userId = req.userId;
    const { mikrotikId = null, last = "last_day" } = req.query;

    const company = await CompanyInformation.findOne({ where: { userId } });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found" });
    }

    const scopeCompanyIds = await resolveScopeCompanyIds(req, userId);
    const isMitraScope = req.query.scope === "mitra";

    // Ambil semua vendor milik company (termasuk semua mitra bila scope=mitra)
    const vendor = await Vendor.findAll({
      where: { companyInformationId: { [Op.in]: scopeCompanyIds } },
    });

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req?.["userChildId"] || req.userId,
      },
    });

    if (!vendor.length) {
      return res
        .status(404)
        .json({ success: false, message: "Vendor not found" });
    }
    // Tentukan rentang tanggal dan model yang sesuai
    let startDate;
    const BandwidthModel = getBandwidthModel(last);
    const tableAlias = getBandwidthTableAlias(last);

    switch (last) {
      case "last_week":
        startDate = DateTime.now().minus({ days: 7 }).toJSDate();
        break;
      case "last_month":
        // Dari tanggal 1 bulan ini
        startDate = DateTime.now().startOf("month").toJSDate();
        break;
      case "last_year":
        // 12 bulan terakhir
        startDate = DateTime.now()
          .minus({ months: 11 })
          .startOf("month")
          .toJSDate();
        break;
      case "14_day":
        startDate = DateTime.now().minus({ days: 14 }).toJSDate();
        break;
      case "last_day":
      default:
        startDate = DateTime.now().minus({ days: 1 }).toJSDate();
        break;
    }

    const whereLog = {
      createdAt: { [Op.gte]: startDate },
      vendorMikrotikId: isMitraScope
        ? vendor.map((v) => v.vendorMikrotikId).filter(Boolean)
        : getPermission?.mikrotikAccessList
            ?.split(",")
            .map((item) => Number(item))
            .filter(Boolean),
    };

    if (mikrotikId) whereLog.vendorMikrotikId = mikrotikId;

    // 1️⃣ Agregasi penggunaan per member (hanya 5 baris teratas)
    const topAgg = await BandwidthModel.findAll({
      attributes: [
        "memberId",
        [fn("SUM", literal("usageRx + usageTx")), "totalUsage"],
        [fn("SUM", col(`${tableAlias}.usageTx`)), "download"],
        [fn("SUM", col(`${tableAlias}.usageRx`)), "upload"],
      ],
      where: whereLog,
      group: ["memberId"],
      order: [[literal("totalUsage"), "DESC"]],
      limit: 5,
      raw: true,
    });

    if (!topAgg.length) {
      return res.json({ success: true, data: [] });
    }

    // 2️⃣ Ambil data member dengan User dan VendorPackage
    // Scope ke vendor milik company agar member lintas perusahaan (tag log
    // sama karena berbagi router fisik) tidak ikut tampil.
    const memberIds = topAgg.map((r) => r.memberId);
    const members = await Member.findAll({
      where: {
        id: { [Op.in]: memberIds },
        vendorId: { [Op.in]: vendor.map((v) => v.id) },
      },
      attributes: ["id", "username", "customerCode", "isConnected"],
      include: [
        {
          model: Users,
          attributes: ["name", "email", "imageProfile"],
          required: false,
        },
        {
          model: VendorPackage,
          attributes: ["name"],
          required: false,
        },
      ],
    });

    // Gabungkan hasil agregasi dengan data member (drop member di luar scope)
    const topMembers = topAgg
      .map((agg) => {
        const mem = members.find((m) => m.id === agg.memberId);
        if (!mem) return null;
        return {
          memberId: agg.memberId,
          totalUsage: agg.totalUsage,
          download: agg.download,
          upload: agg.upload,
          member: mem.get({ plain: true }),
        };
      })
      .filter(Boolean);

    return res.json({ success: true, data: topMembers });
  } catch (error) {
    console.error("getTopMemberUsage error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getMemberAlertLogs = async (req, res) => {
  try {
    const userId = req.userId;
    const {
      mikrotikId = null,
      page = 1,
      pageSize = 10,
      search = null,
      status = "",
    } = req.query;

    const company = await CompanyInformation.findOne({
      where: { userId },
    });

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const scopeCompanyIds = await resolveScopeCompanyIds(req, userId);

    let vendorWhere = {};
    const vendor = await Vendor.findAll({
      where: {
        companyInformationId: { [Op.in]: scopeCompanyIds },
      },
    });

    if (!vendor.length) {
      return res.status(404).json({
        success: false,
        message: "Vendor not found",
      });
    }

    vendorWhere.vendorId = {
      [Op.in]: vendor.map((item) => item.id),
    };

    let memberWhere = {
      ...vendorWhere,
    };

    if (search) {
      memberWhere[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { customerCode: { [Op.like]: `%${search}%` } },
      ];
    }

    const offset = (Number(page) - 1) * Number(pageSize);
    const limit = Number(pageSize);
    let whereStatus = {};
    if (status) {
      whereStatus = {
        status: {
          [Op.in]: status.split(","),
        },
      };
    }
    const { count, rows } = await MemberAlertLog.findAndCountAll({
      attributes: [
        "id",
        "metric",
        "metricValue",
        "status",
        "triggeredAt",
        "sentAt",
        "resolvedAt",
      ],
      include: [
        {
          model: Member,
          attributes: ["id", "customerCode"],
          where: memberWhere,
          required: true,
          include: [
            {
              model: Vendor,
              where: { companyInformationId: { [Op.in]: scopeCompanyIds } },
              required: true,
            },
            {
              model: Users,
              attributes: ["name", "email", "imageProfile"],
              required: false,
            },
          ],
        },
        {
          model: MemberAlertConfig,
          attributes: ["severity", "thresholdValue", "thresholdType"],
          required: true,
        },
      ],
      where: {
        ...whereStatus,
      },
      order: [["triggeredAt", "DESC"]],
      offset,
      limit,
    });

    return res.json({
      success: true,
      data: {
        rows,
        count,
        page: Number(page),
        pageSize: Number(pageSize),
        totalPages: Math.ceil(count / Number(pageSize)),
      },
    });
  } catch (error) {
    console.error("getMemberAlertLogs error:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
