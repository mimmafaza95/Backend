import { Op, fn, col, literal } from "sequelize";
import { DateTime } from "luxon";
import Member from "../../models/Member.js";
import MemberBandwidthLog from "../../models/MemberBandwidthLog.js";
import MemberAlertLog from "../../models/MemberAlertLog.js";
import VendorPackage from "../../models/VendorPackage.js";
import Users from "../../models/Users.js";
import MemberAlertConfig from "../../models/MemberAlertConfig.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Vendor from "../../models/Vendor.js";

export const getMonitoringDashboard = async (req, res) => {
  try {
    const userId = req.userId;
    const { mikrotikId = null, last = "last_day" } = req.query;

    const company = await CompanyInformation.findOne({ where: { userId } });
    if (!company)
      return res.json({ success: false, message: "Company not found" });

    let sinceDate = resolveDateRange(last);

    let vendorFilter = {};
    let memberIncludeForLog = [];

    const vendor = await Vendor.findAll({
      where: { companyInformationId: company.id },
      attributes: ["id", "vendorMikrotikId"],
    });

    if (!vendor.length)
      return res.json({ success: false, message: "Vendor not found" });

    vendorFilter.vendorId = {
      [Op.in]: vendor.map((item) => item.id),
    };

    memberIncludeForLog = [
      {
        model: Member,
        attributes: [], // IMPORTANT: Don't select Member columns to avoid GROUP BY conflict
        where: {
          vendorId: {
            [Op.in]: vendor.map((item) => item.id),
          },
        },
        required: true,
      },
    ];

    const totalTraffic = await MemberBandwidthLog.findOne({
      attributes: [[fn("SUM", literal("usageRx + usageTx")), "totalBytes"]],
      where: { createdAt: { [Op.gte]: sinceDate } },
      include: memberIncludeForLog,
      raw: true,
    });
    const totalBandwidthBytes = Number(totalTraffic?.totalBytes || 0);

    const vendorIds = vendor.map((item) => item.id);
    const memberWhere = { vendorId: { [Op.in]: vendorIds } };

    const [totalMember, activeMember] = await Promise.all([
      Member.count({ where: memberWhere }),
      Member.count({ where: { ...memberWhere, isConnected: true } }),
    ]);

    // Rata-rata bandwidth speed menggunakan rateRx dan rateTx (dalam bps)
    const avgTraffic = await MemberBandwidthLog.findOne({
      attributes: [
        [fn("AVG", col("member_bandwidth_log.rateRx")), "avgRateRx"],
        [fn("AVG", col("member_bandwidth_log.rateTx")), "avgRateTx"],
        [fn("MAX", col("member_bandwidth_log.rateRx")), "maxRateRx"],
        [fn("MAX", col("member_bandwidth_log.rateTx")), "maxRateTx"],
      ],
      where: { createdAt: { [Op.gte]: sinceDate } },
      include: memberIncludeForLog,
      raw: true,
    });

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

    const avgRateRxBps = Number(avgTraffic?.avgRateRx || 0); // Rx = user upload
    const avgRateTxBps = Number(avgTraffic?.avgRateTx || 0); // Tx = user download
    const maxRateRxBps = Number(avgTraffic?.maxRateRx || 0);
    const maxRateTxBps = Number(avgTraffic?.maxRateTx || 0);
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

    const criticalAlerts = await MemberAlertLog.count({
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
    });

    const { attributes, group, order, realtimeStart } =
      getTrafficQueryParams(last);
    const trafficRaw = await MemberBandwidthLog.findAll({
      attributes,
      where: { createdAt: { [Op.gte]: sinceDate } },
      include: memberIncludeForLog,
      group,
      order,
      raw: true,
    });

    const trafficAggregate = await buildTrafficAggregate(
      trafficRaw,
      last,
      realtimeStart,
      memberIncludeForLog,
    );

    const packageDistributionRaw = await VendorPackage.findAll({
      attributes: ["id", "name", [fn("COUNT", col("members.id")), "total"]],
      include: [
        {
          model: Member,
          attributes: [],
          required: false,
          ...(mikrotikId ? { where: memberWhere } : {}),
        },
      ],
      where: { companyInformationId: company.id, type: "monthly" },
      group: ["vendor_package.id"],
      raw: true,
    });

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
        summary: {
          totalBandwidth: totalBandwidthBytes,
          sessionActive: { active: activeMember, total: totalMember },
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
        trafficAggregate,
        packageDistribution,
      },
    });
  } catch (error) {
    console.error("getMonitoringDashboard error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getTrafficQueryParams = (last) => {
  let attributes = [],
    group = [],
    order = [],
    realtimeStart = null;

  if (last === "last_week") {
    const sinceDate = DateTime.now()
      .minus({ days: 6 })
      .startOf("day")
      .toJSDate();
    attributes = [
      [fn("DATE", col("member_bandwidth_log.createdAt")), "dateKey"],
      [fn("SUM", col("usageTx")), "download"], // Tx = user download
      [fn("SUM", col("usageRx")), "upload"], // Rx = user upload
    ];
    group = [literal("dateKey")];
    order = [[literal("dateKey"), "ASC"]];
    realtimeStart = sinceDate;
  } else {
    const sinceDate = DateTime.now().minus({ days: 1 }).toJSDate();
    attributes = [
      [
        fn("DATE_FORMAT", col("member_bandwidth_log.createdAt"), "%H:00"),
        "label",
      ],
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
) => {
  if (last === "last_week") {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = DateTime.now().minus({ days: i });
      days.push({
        dateKey: d.toFormat("yyyy-LL-dd"),
        label: d.setLocale("id").toFormat("cccc"),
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

    const realtime = await MemberBandwidthLog.findOne({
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
  const now = new Date();

  switch (last) {
    case "last_day":
      return new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000);

    case "last_week":
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    case "14_day":
      return new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    default:
      return new Date(now.getTime() - 24 * 60 * 60 * 1000); // default 24 jam
  }
};

export const getTopMemberUsage = async (req, res) => {
  try {
    const userId = req.userId;
    const { mikrotikId = null, last = "last_day" } = req.query;

    const company = await CompanyInformation.findOne({
      where: { userId },
    });

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    let vendorWhere = {};
    const vendor = await Vendor.findAll({
      where: {
        companyInformationId: company.id,
      },
    });

    if (!vendor.length) {
      return res.status(404).json({
        success: false,
        message: "Vendor not found",
      });
    }

    vendorWhere.vendorId = {
      [Op.in]: vendor.map((v) => v.id),
    };

    let startDate;
    switch (last) {
      case "last_week":
        startDate = DateTime.now().minus({ days: 7 }).toJSDate();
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
      createdAt: {
        [Op.gte]: startDate,
      },
    };

    if (mikrotikId) {
      whereLog.vendorMikrotikId = mikrotikId;
    }

    const topMembers = await MemberBandwidthLog.findAll({
      attributes: [
        "memberId",
        [fn("SUM", literal("usageRx + usageTx")), "totalUsage"],
        [fn("SUM", col("member_bandwidth_log.usageTx")), "download"], // Tx = user download
        [fn("SUM", col("member_bandwidth_log.usageRx")), "upload"], // Rx = user upload
      ],
      where: whereLog,
      include: [
        {
          model: Member,
          attributes: ["id", "username", "customerCode", "isConnected"],
          where: vendorWhere,
          required: true,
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
        },
      ],
      group: ["memberId"],
      order: [[literal("totalUsage"), "DESC"]],
      limit: 5,
    });

    return res.json({
      success: true,
      data: topMembers,
    });
  } catch (error) {
    console.error("getTopMemberUsage error:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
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

    let vendorWhere = {};
    const vendor = await Vendor.findAll({
      where: {
        companyInformationId: company.id,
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
              where: { companyInformationId: company.id },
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
