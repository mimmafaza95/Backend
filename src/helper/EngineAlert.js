import MemberAlertConfig from "../models/MemberAlertConfig.js";
import MemberAlertMember from "../models/MemberAlertMember.js";
import MemberAlertLog from "../models/MemberAlertLog.js";
import MemberBandwidthLog from "../models/MemberBandwidthLog.js";
import { Op } from "sequelize";
import Vendor from "../models/Vendor.js";
import MemberAlertRecipients from "../models/MemberAlertRecipients.js";
import UserPermissions from "../models/UserPermissions.js";
import WhatsappModule from "../models/WhatsappModule.js";
import { transporter } from "../config/Mailer.js";
import VendorSmtp from "../models/VendorSmtp.js";
import { createJobsWhatsappBroadcast } from "./job/jobWhatsappBot.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Member from "../models/Member.js";
import Users from "../models/Users.js";
import MemberMonitoringConfig from "../models/MemberMonitoringConfig.js";
import { createJobsWebPush } from "./job/jobWebPush.js";
import LogActivity from "../models/LogActivity.js";
import dotenv from "dotenv";
dotenv.config();

/**
 * MAIN ENGINE
 */
export const runMemberAlertEngine = async (logs, vendorId) => {
  try {
    const vendor = await Vendor.findByPk(vendorId);
    if (!vendor) return;

    const alertConfigs = await MemberAlertConfig.findAll({
      where: {
        isActive: true,
        companyInformationId: vendor.companyInformationId,
      },
      include: [
        {
          model: MemberAlertMember,
          as: "members",
          required: false,
        },
      ],
    });

    if (!alertConfigs.length) return;

    for (const log of logs) {
      for (const config of alertConfigs) {
        try {
          // --- SCOPE FILTER ---
          if (config.scope === "member") {
            const memberIds = config.members.map((m) => m.memberId);
            if (!memberIds.includes(log.memberId)) continue;
          }

          // --- MEMBER TYPE FILTER ---
          if (
            config.memberType !== "all" &&
            config.memberType !== log.memberType
          )
            continue;

          // --- METRIC VALUE ---
          const metricValue = resolveMetricValue(config.metric, log);
          if (metricValue === null) continue;

          // --- EXISTING ALERT ---
          const existingAlert = await MemberAlertLog.findOne({
            where: {
              memberId: log.memberId,
              memberAlertConfigId: config.id,
              status: { [Op.in]: ["triggered", "sent"] },
            },
          });

          // --- CHECK IF ALERT SHOULD TRIGGER ---
          const isMatch = compareValue(
            metricValue,
            config.operator,
            config.thresholdValue,
            config.thresholdType,
            log,
          );

          if (isMatch) {
            // duration check
            if (config.durationSec > 0) {
              const durationOk = await checkDuration(log.memberId, config, log);
              if (!durationOk) continue;
            }

            // cooldown check
            const inCooldown = await checkCooldown(
              log.memberId,
              config.id,
              config.cooldownSec,
            );
            if (inCooldown) continue;

            // trigger only if no active alert
            if (!existingAlert) {
              await triggerAlert(log, config, metricValue);
            }
          } else if (existingAlert) {
            // --- RESOLVE ALERT ---
            await resolveAlert(log, config, existingAlert);
          }
        } catch (err) {
          console.error("Alert Engine Error:", err);
        }
      }
    }
  } catch (err) {
    console.error("runMemberAlertEngine error:", err);
  }
};

// --- RESOLVE METRIC ---
const resolveMetricValue = (metric, log) => {
  switch (metric) {
    case "rx":
      return Number(log.lastRxBytes || 0); // delta bisa dihitung sebelumnya
    case "tx":
      return Number(log.lastTxBytes || 0);
    case "total":
      return Number(log.lastTotalBytes || 0);
    case "session":
      return Number(log.sessionCount || 0);
    case "uptime":
      return Number(log.uptimeSec || 0);
    case "downtime":
      return log.isOnline ? 0 : Number(log.uptimeSec || 0);
    case "status":
      return log.isOnline ? 1 : 0;
    default:
      return null;
  }
};

// --- COMPARE VALUE (support percentage / absolute) ---
const compareValue = (
  value,
  operator,
  threshold,
  thresholdType = "absolute",
  log = null,
) => {
  let compareTarget = threshold;

  if (thresholdType === "percentage") {
    if (!log) return false;
    const baseValue = log.totalBytes || 1; // gunakan totalBytes sebagai base
    compareTarget = (baseValue * threshold) / 100;
  }

  switch (operator) {
    case ">":
      return value > compareTarget;
    case ">=":
      return value >= compareTarget;
    case "<":
      return value < compareTarget;
    case "<=":
      return value <= compareTarget;
    case "=":
      return value == compareTarget;
    default:
      return false;
  }
};

const checkDuration = async (memberId, config, currentLog) => {
  const since = new Date(Date.now() - config.durationSec * 1000);
  const logs = await MemberBandwidthLog.findAll({
    where: {
      memberId,
      createdAt: {
        [Op.gte]: since,
      },
    },
  });

  if (!logs.length) return false;

  return logs.every((l) => {
    const val = resolveMetricValue(config.metric, l);
    return compareValue(val, config.operator, config.thresholdValue);
  });
};

const checkCooldown = async (memberId, alertId, cooldownSec) => {
  const since = new Date(Date.now() - cooldownSec * 1000);
  const logs = await MemberAlertLog.findAll({
    where: {
      memberId,
      memberAlertConfigId: alertId,
      createdAt: {
        [Op.gte]: since,
      },
    },
  });

  if (!logs.length) return false;
  return true;
};

// Check recovery cooldown - mencegah spam notifikasi recovery
const checkRecoveryCooldown = async (memberId, alertId, cooldownSec) => {
  if (!cooldownSec || cooldownSec <= 0) return false;

  const since = new Date(Date.now() - cooldownSec * 1000);
  const recentResolvedLogs = await MemberAlertLog.findAll({
    where: {
      memberId,
      memberAlertConfigId: alertId,
      status: "resolved",
      resolvedAt: {
        [Op.gte]: since,
      },
    },
  });

  // Jika ada resolved log dalam periode cooldown, skip kirim notifikasi
  return recentResolvedLogs.length > 0;
};

const triggerAlert = async (log, config, value) => {
  // cek apakah sudah ada alert aktif
  const existing = await MemberAlertLog.findOne({
    where: {
      memberId: log.memberId,
      memberAlertConfigId: config.id,
      status: {
        [Op.in]: ["triggered", "sent"],
      },
    },
  });

  const getConfigGlobal = await MemberMonitoringConfig.findOne({
    where: {
      companyInformationId: config.companyInformationId,
    },
  });

  const getCompany = await CompanyInformation.findByPk(
    config.companyInformationId,
    {
      attributes: ["id", "vendorCode", "name", "userId", "whatsappNo"],
    },
  );

  const getMember = await Member.findByPk(log.memberId, {
    attributes: ["id", "username", "memberType", "vendorId"],
    include: {
      model: Users,
      attributes: ["name", "email"],
    },
  });

  if (existing) {
    return;
  }

  const alertLog = await MemberAlertLog.create({
    memberId: log.memberId,
    memberAlertConfigId: config.id,
    memberType: log.memberType,
    metric: config.metric,
    metricValue: value,
    status: "triggered",
    triggeredAt: new Date(
      new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }),
    ),
  });

  // ======================
  // DISPATCH
  // ======================
  const getUserConfig = await MemberAlertRecipients.findAll({
    where: {
      memberAlertConfigId: config.id,
    },
  });

  const listUserId = [
    ...new Set([
      ...getUserConfig.map((item) => item.userId),
      getCompany.userId,
    ]),
  ];

  const getListUser = await Users.findAll({
    where: {
      id: {
        [Op.in]: listUserId,
      },
    },
    attributes: ["email"],
    include: {
      model: UserPermissions,
      attributes: ["whatsappNo"],
    },
  });

  const listEmail = getListUser.map((item) => item.email).filter(Boolean);
  const listWa = [
    ...new Set([
      ...getListUser
        .map((item) => item.user_permission?.whatsappNo)
        .filter(Boolean),
      getCompany.whatsappNo,
    ]),
  ].filter(Boolean);
  let dataMessage = buildMonitoringMessage({
    company: getCompany,
    log,
    member: getMember,
    config,
    metricValue: value,
  });
  let dataMesageMail = buildMonitoringEmailHtml({
    company: getCompany,
    log,
    member: getMember,
    config,
    metricValue: value,
  });

  if (config.sendWhatsapp && getConfigGlobal.whatsappModuleId) {
    sendWhatsappUser(
      getConfigGlobal.whatsappModuleId,
      listWa,
      dataMessage,
      getCompany,
      log,
    );
  }

  if (config.sendEmail && getConfigGlobal.vendorSmtpId) {
    sendEmailUser(
      config,
      getConfigGlobal.vendorSmtpId,
      listEmail,
      dataMesageMail,
      getCompany,
    );
  }

  const formattedValue = formatMetricValue(config.metric, value);

  createJobsWebPush({
    companyId: getCompany.vendorCode,
    listUserId,
    message: {
      type: "notif_alert",
      title: `🚨 ALERT: ${config.name}`,
      message: `${log.username} - ${config.metric}: ${formattedValue}`,
      url: "/monitoring/log-and-notification", // sesuaikan dengan route frontend
    },
    logActivityData: listUserId.map((item) => {
      return {
        title: `Alert Monitoring: ${config.name}`,
        logType: "alert",
        method: "SYSTEM",
        payload: JSON.stringify({ log, config, value }),
        action: "trigger_alert",
        icon: "pi pi-bell",
        severity: config.severity || "info",
        message: `Pelanggan <b>${log.username}</b> memicu alert <b>${config.name}</b>.<br/>Nilai: ${formattedValue}`,
        userId: item,
        vendorId: getMember.vendorId, // ID Vendor utama pemilk pelanggan ini
      };
    }),
  });

  // update jadi sent, TAPI TETAP AKTIF
  await alertLog.update({
    status: "sent",
    sentAt: new Date(),
  });

  console.log(
    `🚨 ALERT: ${config.name} | ${log.username} | ${config.metric} = ${value}`,
  );
};

const formatThresholdValue = (thresholdType, thresholdValue, metric) => {
  if (thresholdType === "duration") {
    return formatDuration(thresholdValue);
  }
  if (thresholdType === "boolean") {
    return thresholdValue ? "true" : "false";
  }
  if (["rx", "tx", "total"].includes(metric)) {
    return formatBytes(thresholdValue);
  }
  return thresholdValue;
};

const getOperatorLabel = (operator) => {
  const labels = {
    gt: ">",
    gte: ">=",
    lt: "<",
    lte: "<=",
    eq: "=",
    neq: "!=",
  };
  return labels[operator] || operator;
};

const getMetricLabel = (metric) => {
  const labels = {
    status: "Status Koneksi",
    isOnline: "Status Online",
    uptimeSec: "Uptime",
    rx: "RX Usage",
    tx: "TX Usage",
    total: "Total Usage",
    downloadSpeed: "Download Speed",
    uploadSpeed: "Upload Speed",
  };
  return labels[metric] || metric;
};

const formatMetricValue = (metric, value) => {
  if (metric === "isOnline" || metric === "status") {
    return value ? "🟢 ONLINE" : "🔴 OFFLINE";
  }
  if (["uptimeSec", "sessionDuration"].includes(metric)) {
    return formatDuration(value);
  }
  if (["rx", "tx", "total"].includes(metric)) {
    return formatBytes(value);
  }
  if (["downloadSpeed", "uploadSpeed"].includes(metric)) {
    return formatBytes(value) + "/s";
  }
  return value;
};

const buildMonitoringMessage = ({
  company,
  log,
  member,
  config,
  metricValue,
}) => {
  const onlineStatus = log.isOnline
    ? `🟢 ONLINE (uptime ${formatDuration(log.uptimeSec)})`
    : `🔴 OFFLINE`;
  const alertIcon = "🚨";

  const metricLabel = getMetricLabel(config.metric);
  const formattedValue = formatMetricValue(config.metric, metricValue);
  const operatorSymbol = getOperatorLabel(config.operator);
  const formattedThreshold = formatThresholdValue(
    config.thresholdType,
    config.thresholdValue,
    config.metric,
  );

  return `
${alertIcon} *ALERT: ${config.name}* ${alertIcon}

📊 *Kondisi Alert*
Metric: ${metricLabel} ${operatorSymbol} ${formattedThreshold}
Nilai Saat Ini: ${formattedValue}

🏢 *Info Perusahaan*
Perusahaan: ${company.name}
${log.routerIdentity ? `Router: ${log.routerIdentity}` : ""}

👤 *Info Pelanggan*
Nama: ${member?.user?.name || "-"}
Email: ${member?.user?.email || "-"}
Username: ${log.username || "-"}
Service: ${log.memberType}
Status: ${onlineStatus}

🔧 *Info Teknis*
${log.ipAddress ? `IP: ${log.ipAddress}` : ""}
${log.macAddress ? `MAC: ${log.macAddress}` : ""}

📈 *Data Usage (Delta Interval)*
RX: ${formatBytes(log.lastRxBytes)}
TX: ${formatBytes(log.lastTxBytes)}
Total: ${formatBytes(log.lastTotalBytes)}

🕐 *Waktu Alert*
${new Intl.DateTimeFormat("id-ID", {
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Asia/Jakarta",
}).format(new Date())}

⚠️ Mohon segera dilakukan pengecekan pada member terkait.
`;
};

const buildMonitoringEmailHtml = ({
  company,
  log,
  member,
  config,
  metricValue,
}) => {
  const onlineStatus = log.isOnline ? "ONLINE" : "OFFLINE";
  const statusColor = log.isOnline ? "#28a745" : "#dc3545";
  const metricLabel = getMetricLabel(config.metric);
  const formattedValue = formatMetricValue(config.metric, metricValue);
  const operatorSymbol = getOperatorLabel(config.operator);
  const formattedThreshold = formatThresholdValue(
    config.thresholdType,
    config.thresholdValue,
    config.metric,
  );

  return `
<style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; border-radius: 8px 8px 0 0; }
    .section { margin: 20px 0; }
    .section-title { font-weight: bold; color: #667eea; margin-bottom: 10px; font-size: 16px; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 8px 5px; }
    td:first-child { font-weight: 600; width: 40%; }
    .status { font-weight: bold; color: ${statusColor}; }
</style>

<div class="container">
    <div class="header">
        <h2>🚨 ALERT: ${config.name}</h2>
        <p style="margin:0;">Metric: ${metricLabel} ${operatorSymbol} ${formattedThreshold}</p>
    </div>

    <div class="section">
        <div class="section-title">🏢 Info Perusahaan</div>
        <table>
            <tr><td>Perusahaan</td><td>${company.name}</td></tr>
            ${log.routerIdentity ? `<tr><td>Router</td><td>${log.routerIdentity}</td></tr>` : ""}
        </table>
    </div>

    <div class="section">
        <div class="section-title">👤 Info Pelanggan</div>
        <table>
            <tr><td>Nama</td><td>${member?.user?.name || "-"}</td></tr>
            <tr><td>Email</td><td>${member?.user?.email || "-"}</td></tr>
            <tr><td>Username</td><td>${log.username || "-"}</td></tr>
            <tr><td>Service</td><td>${log.memberType}</td></tr>
            <tr><td>Status</td><td class="status">${onlineStatus}</td></tr>
        </table>
    </div>

    <div class="section">
        <div class="section-title">🔧 Info Teknis</div>
        <table>
            ${log.ipAddress ? `<tr><td>IP Address</td><td>${log.ipAddress}</td></tr>` : ""}
            ${log.macAddress ? `<tr><td>MAC Address</td><td>${log.macAddress}</td></tr>` : ""}
            <tr><td>Uptime</td><td>${formatDuration(log.uptimeSec)}</td></tr>
        </table>
    </div>

    <div class="section">
        <div class="section-title">📈 Data Usage (Delta Interval)</div>
        <table>
            <tr><td>RX</td><td>${formatBytes(log.lastRxBytes)}</td></tr>
            <tr><td>TX</td><td>${formatBytes(log.lastTxBytes)}</td></tr>
            <tr><td>Total</td><td>${formatBytes(log.lastTotalBytes)}</td></tr>
        </table>
    </div>

    <div class="section">
        <div class="section-title">🕐 Waktu Alert</div>
        <table>
            <tr><td>Timestamp</td><td>${new Intl.DateTimeFormat("id-ID", {
              year: "numeric",
              month: "long",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              timeZone: "Asia/Jakarta",
            }).format(new Date())}</td></tr>
        </table>
    </div>

    <div style="margin-top:20px; font-size:12px; color:#555;">
        ⚠️ Mohon segera dilakukan pengecekan. <br>
        Email ini dikirim otomatis oleh sistem monitoring.
    </div>
</div>
`;
};

const sendEmailUser = async (
  config,
  vendorSmtpId,
  listEmail = [],
  dataMessageMail,
  company,
) => {
  try {
    let smtpData = null;

    if (vendorSmtpId) {
      smtpData = await VendorSmtp.findByPk(vendorSmtpId);
    }

    const dataMail = {
      host: smtpData?.host || process.env.SMTP_HOST,
      port: smtpData?.port || process.env.SMTP_PORT,
      user: smtpData?.username || process.env.SMTP_USERNAME,
      pass: smtpData?.password || process.env.SMTP_PASSWORD,
      fromEmail: smtpData?.email || process.env.SMTP_FROM_EMAIL,
    };

    // Validasi minimal
    if (!dataMail.host || !dataMail.port || !dataMail.user || !dataMail.pass) {
      throw new Error(
        "Konfigurasi SMTP tidak lengkap (baik dari DB maupun ENV)",
      );
    }

    const transport = transporter(
      dataMail.host,
      dataMail.user,
      dataMail.pass,
      dataMail.port,
    );

    // Optional tapi sangat disarankan
    await transport.verify();

    const results = [];

    for (const email of listEmail) {
      try {
        const info = await transport.sendMail({
          from: `${company.name} <${dataMail.fromEmail}>`,
          to: email,
          subject: config.name,
          context: {
            content: dataMessageMail,
            company,
          },
          template: "reminder_member",
        });

        results.push({
          email,
          status: "success",
          messageId: info.messageId,
        });
      } catch (err) {
        console.error(`❌ Gagal kirim email ke ${email}:`, err.message);

        results.push({
          email,
          status: "failed",
          error: err.message,
        });
      }
    }

    console.log(
      {
        success: true,
        total: listEmail.length,
        results,
      },
      "ini gaes",
    );

    return {
      success: true,
      total: listEmail.length,
      results,
    };
  } catch (error) {
    console.error("🔥 Error di sendEmailUser:", error.message);

    return {
      success: false,
      error: error.message,
    };
  }
};

const sendWhatsappUser = async (
  whatsappModuleId,
  listWa,
  dataMessage,
  company,
) => {
  const getModule = await WhatsappModule.findByPk(whatsappModuleId);
  let target = listWa.map((item) => {
    return {
      number: item,
      message: dataMessage,
    };
  });

  for (let i = 0; i < target.length; i++) {
    const element = target[i];
    createJobsWhatsappBroadcast({
      companyId: company.vendorCode,
      token: getModule.token,
      body: [element],
    });
  }
};

const formatBytes = (bytes, decimals = 2) => {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
};

const formatDuration = (seconds) => {
  if (!seconds || seconds === 0) return "0 detik";

  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  let result = [];
  if (h > 0) result.push(`${h} jam`);
  if (m > 0) result.push(`${m} menit`);
  if (s > 0) result.push(`${s} detik`);

  return result.join(" ");
};

const resolveAlert = async (log, config, existingAlert) => {
  // 1. Update status
  await existingAlert.update({
    status: "resolved",
    resolvedAt: new Date(),
  });
  console.log(`✅ RESOLVED: ${config.name} | ${log.username}`);

  // 2. Check recovery cooldown - mencegah spam notifikasi recovery
  const inRecoveryCooldown = await checkRecoveryCooldown(
    log.memberId,
    config.id,
    config.cooldownSec,
  );

  if (inRecoveryCooldown) {
    console.log(
      `⏳ RECOVERY COOLDOWN: Skipping notification for ${log.username}`,
    );
    return;
  }

  try {
    // 2. Fetch dependencies
    const getConfigGlobal = await MemberMonitoringConfig.findOne({
      where: {
        companyInformationId: config.companyInformationId,
      },
    });

    const getCompany = await CompanyInformation.findByPk(
      config.companyInformationId,
      {
        attributes: ["id", "vendorCode", "name", "userId", "whatsappNo"],
      },
    );

    const getMember = await Member.findByPk(log.memberId, {
      attributes: ["id", "username", "memberType"],
      include: {
        model: Users,
        attributes: ["name", "email"],
      },
    });

    // 3. Get Recipients
    const getUserConfig = await MemberAlertRecipients.findAll({
      where: {
        memberAlertConfigId: config.id,
      },
    });
    const listUserId = [...new Set([
      ...getUserConfig.map((item) => item.userId),
      getCompany.userId,
    ])];
    const getListUser = await Users.findAll({
      where: {
        id: {
          [Op.in]: listUserId,
        },
      },
      attributes: ["email"],
      include: {
        model: UserPermissions,
        attributes: ["whatsappNo"],
      },
    });

    const listEmail = getListUser.map((item) => item.email).filter(Boolean);
    const listWa = [...new Set([
      ...getListUser
        .map((item) => item.user_permission?.whatsappNo)
        .filter(Boolean),
      getCompany.whatsappNo,
    ])].filter(Boolean);

    // 4. Build Messages
    const metricValue = resolveMetricValue(config.metric, log);
    const dataMessage = buildRecoveryMessage({
      company: getCompany,
      log,
      member: getMember,
      config,
      metricValue,
    });
    const dataMessageMail = buildRecoveryEmailHtml({
      company: getCompany,
      log,
      member: getMember,
      config,
      metricValue,
    });

    // 5. Send
    if (config.sendWhatsapp && getConfigGlobal?.whatsappModuleId) {
      sendWhatsappUser(
        getConfigGlobal.whatsappModuleId,
        listWa,
        dataMessage,
        getCompany,
        log,
      );
    }

    if (config.sendEmail && getConfigGlobal?.vendorSmtpId) {
      sendEmailUser(
        config,
        getConfigGlobal.vendorSmtpId,
        listEmail,
        dataMessageMail,
        getCompany,
      );
    }
  } catch (error) {
    console.error("Error sending recovery notification:", error);
  }
};

const buildRecoveryMessage = ({
  company,
  log,
  member,
  config,
  metricValue,
}) => {
  const alertIcon = "✅";
  return `
${alertIcon} *RECOVERY: ${config.name}* ${alertIcon}

Kondisi alert telah kembali normal.

🏢 *Info Perusahaan*
Perusahaan: ${company.name}
${log.routerIdentity ? `Router: ${log.routerIdentity}` : ""}

👤 *Info Pelanggan*
Nama: ${member?.user?.name || "-"}
Username: ${log.username || "-"}
Status Saat Ini: ${log.isOnline ? "🟢 ONLINE" : "🔴 OFFLINE"}

🕐 *Waktu Pemulihan*
${new Intl.DateTimeFormat("id-ID", {
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Asia/Jakarta",
}).format(new Date())}
`;
};

const buildRecoveryEmailHtml = ({
  company,
  log,
  member,
  config,
  metricValue,
}) => {
  return `
<div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; padding: 20px; border-radius: 8px;">
    <h2 style="color: #28a745; margin-top: 0;">✅ RECOVERY: ${config.name}</h2>
    <p style="font-size: 16px;">Kondisi alert telah kembali normal.</p>
    
    <div style="background: #f9f9f9; padding: 15px; border-radius: 5px; margin: 20px 0;">
        <h3 style="margin-top: 0; font-size: 14px; color: #555;">DETAIL PELANGGAN</h3>
        <table style="width: 100%; border-collapse: collapse;">
            <tr>
                <td style="padding: 5px 0; color: #777;">Nama:</td>
                <td style="padding: 5px 0; font-weight: bold;">${member?.user?.name || "-"}</td>
            </tr>
            <tr>
                <td style="padding: 5px 0; color: #777;">Username:</td>
                <td style="padding: 5px 0; font-weight: bold;">${log.username || "-"}</td>
            </tr>
            <tr>
                <td style="padding: 5px 0; color: #777;">Status Saat Ini:</td>
                <td style="padding: 5px 0; font-weight: bold; color: ${log.isOnline ? "#28a745" : "#dc3545"}">${log.isOnline ? "ONLINE" : "OFFLINE"}</td>
            </tr>
        </table>
    </div>

    <p style="font-size: 12px; color: #999; text-align: center; margin-top: 30px;">
        Notifikasi Otomatis Wiku<br>
        Create at: ${new Date().toLocaleString("id-ID")}
    </p>
</div>
`;
};
