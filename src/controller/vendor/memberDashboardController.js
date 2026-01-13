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

    if (mikrotikId) {
      const vendor = await Vendor.findOne({
        where: { vendorMikrotikId: mikrotikId },
        attributes: ["id", "vendorMikrotikId"],
      });
      if (!vendor)
        return res.json({ success: false, message: "Vendor not found" });

      vendorFilter.vendorId = vendor.id;
      memberIncludeForLog = [
        { model: Member, where: { vendorId: vendor.id }, required: true },
      ];
    }

    const totalTraffic = await MemberBandwidthLog.findOne({
      attributes: [[fn("SUM", col("totalBytes")), "totalBytes"]],
      where: { createdAt: { [Op.gte]: sinceDate } },
      include: memberIncludeForLog,
      raw: true,
    });
    const totalBandwidthBytes = Number(totalTraffic?.totalBytes || 0);

    const memberWhere = vendorFilter.vendorId
      ? { vendorId: vendorFilter.vendorId }
      : {};
    const [totalMember, activeMember] = await Promise.all([
      Member.count({
        where: memberWhere,
        include: { model: Vendor, where: { companyInformationId: company.id } },
      }),
      Member.count({
        where: { ...memberWhere, isConnected: true },
        include: { model: Vendor, where: { companyInformationId: company.id } },
      }),
    ]);

    // Rata-rata bandwidth speed menggunakan rateRx dan rateTx (dalam bps)
    const avgTraffic = await MemberBandwidthLog.findOne({
      attributes: [
        [fn("AVG", col("member_bandwidth_log.rateRx")), "avgRateRx"],
        [fn("AVG", col("member_bandwidth_log.rateTx")), "avgRateTx"],
        [fn("AVG", col("member_bandwidth_log.rxBytes")), "avgRxBytes"],
        [fn("AVG", col("member_bandwidth_log.txBytes")), "avgTxBytes"],
      ],
      where: { createdAt: { [Op.gte]: sinceDate } },
      include: memberIncludeForLog,
      raw: true,
    });

    // Jika rate data ada, gunakan itu. Jika tidak, estimasi dari bytes.
    let avgDownloadMbps, avgUploadMbps, avgBandwidthMbps;

    const hasRateData =
      Number(avgTraffic?.avgRateRx || 0) > 0 ||
      Number(avgTraffic?.avgRateTx || 0) > 0;

    if (hasRateData) {
      // Convert bps to Mbps
      avgDownloadMbps = (
        Number(avgTraffic?.avgRateRx || 0) /
        (1024 * 1024)
      ).toFixed(2);
      avgUploadMbps = (
        Number(avgTraffic?.avgRateTx || 0) /
        (1024 * 1024)
      ).toFixed(2);
      avgBandwidthMbps = (
        (Number(avgTraffic?.avgRateRx || 0) +
          Number(avgTraffic?.avgRateTx || 0)) /
        (1024 * 1024)
      ).toFixed(2);
    } else {
      // Fallback: estimasi dari rata-rata bytes * 8 (convert to bits) / 1024^2 (to Mbps)
      // Ini adalah estimasi karena tidak ada data rate
      avgDownloadMbps = (
        (Number(avgTraffic?.avgRxBytes || 0) * 8) /
        (1024 * 1024)
      ).toFixed(2);
      avgUploadMbps = (
        (Number(avgTraffic?.avgTxBytes || 0) * 8) /
        (1024 * 1024)
      ).toFixed(2);
      avgBandwidthMbps = (
        ((Number(avgTraffic?.avgRxBytes || 0) +
          Number(avgTraffic?.avgTxBytes || 0)) *
          8) /
        (1024 * 1024)
      ).toFixed(2);
    }

    const criticalAlerts = await MemberAlertLog.count({
      include: [
        {
          model: MemberAlertConfig,
          where: { severity: "critical" },
          required: true,
        },
        ...(mikrotikId
          ? [{ model: Member, where: memberWhere, required: true }]
          : []),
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
      memberIncludeForLog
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
      0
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
          avgBandwidthMbps: Number(avgBandwidthMbps),
          avgDownloadMbps: Number(avgDownloadMbps),
          avgUploadMbps: Number(avgUploadMbps),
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
      [fn("SUM", col("rxBytes")), "download"],
      [fn("SUM", col("txBytes")), "upload"],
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
      [fn("SUM", col("rxBytes")), "download"],
      [fn("SUM", col("txBytes")), "upload"],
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
  memberIncludeForLog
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
        "yyyy-LL-dd"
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
    const trafficAggregate = trafficRaw.map((item) => ({
      label: item.label,
      download: Number(item.download || 0),
      upload: Number(item.upload || 0),
    }));

    const realtime = await MemberBandwidthLog.findOne({
      attributes: [
        [fn("SUM", col("rxBytes")), "download"],
        [fn("SUM", col("txBytes")), "upload"],
      ],
      where: { createdAt: { [Op.gte]: realtimeStart } },
      include: memberIncludeForLog,
      raw: true,
    });

    trafficAggregate.push({
      label: "Sekarang",
      download: Number(realtime?.download || 0),
      upload: Number(realtime?.upload || 0),
    });

    return trafficAggregate;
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
    if (mikrotikId) {
      const vendor = await Vendor.findOne({
        where: {
          vendorMikrotikId: mikrotikId,
          companyInformationId: company.id,
        },
      });

      if (!vendor) {
        return res.status(404).json({
          success: false,
          message: "Vendor not found",
        });
      }

      vendorWhere.vendorId = vendor.id;
    }

    let startDate = new Date();
    switch (last) {
      case "last_week":
        startDate.setDate(startDate.getDate() - 7);
        break;
      case "14_day":
        startDate.setDate(startDate.getDate() - 14);
        break;
      case "last_day":
      default:
        startDate.setDate(startDate.getDate() - 1);
        break;
    }

    const topMembers = await MemberBandwidthLog.findAll({
      attributes: [
        "memberId",
        [fn("SUM", col("member_bandwidth_log.totalBytes")), "totalUsage"],
        [fn("SUM", col("member_bandwidth_log.rxBytes")), "download"],
        [fn("SUM", col("member_bandwidth_log.txBytes")), "upload"],
      ],
      where: {
        createdAt: {
          [Op.gte]: startDate,
        },
      },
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
      group: ["member.id"],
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
    if (mikrotikId) {
      const vendor = await Vendor.findOne({
        where: {
          vendorMikrotikId: mikrotikId,
          companyInformationId: company.id,
        },
      });

      if (!vendor) {
        return res.status(404).json({
          success: false,
          message: "Vendor not found",
        });
      }

      vendorWhere.vendorId = vendor.id;
    }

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
