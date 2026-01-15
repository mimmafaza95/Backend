import { Op } from "sequelize";
import { decryptSession } from "../../helper/HelperAll.js";
import Member from "../../models/Member.js";
import MemberBandwidthLog from "../../models/MemberBandwidthLog.js";
import MemberSession from "../../models/MemberSession.js";
import { runMemberAlertEngine } from "../../helper/EngineAlert.js";

/**
 * Parse rate string (e.g., "64.5kbps", "2.2Mbps", "936bps") to bps (bits per second)
 * @param {string} rateStr - Rate string like "64.5kbps", "2.2Mbps", "0bps"
 * @returns {number} Rate in bps
 */
const parseRateToBps = (rateStr) => {
  if (!rateStr || typeof rateStr !== "string") return 0;

  // Convert to lowercase for consistent matching
  const str = rateStr.toLowerCase().trim();

  // Extract numeric value (including decimals)
  const numMatch = str.match(/^([\d.]+)/);
  if (!numMatch) return 0;

  const value = parseFloat(numMatch[1]);
  if (isNaN(value)) return 0;

  // Determine multiplier based on unit suffix
  if (str.includes("gbps")) {
    return Math.round(value * 1000000000); // Gbps to bps
  } else if (str.includes("mbps")) {
    return Math.round(value * 1000000); // Mbps to bps
  } else if (str.includes("kbps")) {
    return Math.round(value * 1000); // Kbps to bps
  } else {
    return Math.round(value); // Already in bps
  }
};

export const receiveDataQueues = async (req, res) => {
  const authHeader = req.headers["authorization"];

  try {
    if (!authHeader) {
      return res.status(401).json({
        success: false,
        message: "Authorization header missing",
      });
    }

    const { queues = [], routerIdentity } = req.body;
    console.log(authHeader,'ini header')
    console.log(decryptSession(authHeader),'hasil decrypt')
    const dataVendor = JSON.parse(decryptSession(authHeader));
    console.log(queues, "ini queueus");
    const allMembers = await Member.findAll({
      where: { vendorId: dataVendor.vendorId },
      attributes: ["id", "username", "memberType"],
      include: {
        model: MemberBandwidthLog,
        attributes: [
          "rxBytes",
          "txBytes",
          "totalBytes",
          "lastRxBytes",
          "lastTxBytes",
        ],
        limit: 1,
        order: [["createdAt", "DESC"]],
      },
    });

    const queueMap = {};
    const queMapIp = {};

    for (const q of queues) {
      if (!q.target || !q.bytes || !q.name) continue;

      const ip = q.target.split("/")[0];
      const baseName = normalizeQueueName(q.name);
      const [rx, tx] = q.bytes.split("/").map((v) => parseInt(v || 0));
      if (isNaN(rx) || isNaN(tx)) continue;

      // Parse rate (format: "rx/tx" e.g. "64.5kbps/2.2Mbps")
      let rateRx = 0,
        rateTx = 0;
      if (q.rate) {
        const [rRxStr, rTxStr] = q.rate.split("/");
        rateRx = parseRateToBps(rRxStr);
        rateTx = parseRateToBps(rTxStr);
      }

      let uniqueName = parseUniqueName(q.name);
      let service = getServiceType(q.name);

      if (!queueMap[uniqueName]) {
        queueMap[uniqueName] = {
          name: baseName,
          rxBytes: 0,
          txBytes: 0,
          totalBytes: 0,
          rateRx: 0,
          rateTx: 0,
          ips: new Set(),
          service,
          raws: [],
        };
      }
      if (!queMapIp[ip]) {
        queMapIp[ip] = {
          name: baseName,
          rxBytes: 0,
          txBytes: 0,
          totalBytes: 0,
          rateRx: 0,
          rateTx: 0,
          ips: new Set(),
          service,
          raws: [],
        };
      }

      queueMap[uniqueName].rxBytes += rx;
      queueMap[uniqueName].txBytes += tx;
      queueMap[uniqueName].totalBytes += rx + tx;
      queueMap[uniqueName].rateRx = Math.max(
        queueMap[uniqueName].rateRx,
        rateRx
      );
      queueMap[uniqueName].rateTx = Math.max(
        queueMap[uniqueName].rateTx,
        rateTx
      );
      queueMap[uniqueName].ips.add(ip);
      queueMap[uniqueName].raws.push(q);

      queMapIp[ip].rxBytes += rx;
      queMapIp[ip].txBytes += tx;
      queMapIp[ip].totalBytes += rx + tx;
      queMapIp[ip].rateRx = Math.max(queMapIp[ip].rateRx, rateRx);
      queMapIp[ip].rateTx = Math.max(queMapIp[ip].rateTx, rateTx);
      queMapIp[ip].ips.add(ip);
      queMapIp[ip].raws.push(q);
    }

    const logs = [];

    for (const member of allMembers) {
      let rxNow = 0,
        txNow = 0,
        totalNow = 0;
      let ipAddress = null;
      let rawData = [];
      let uptimeSec = 0;
      let lastRxBytes = 0;
      let lastTxBytes = 0;
      let lastTotalBytes = 0;
      let rxBytes = rxNow;
      let txBytes = txNow;
      let totalBytes = totalNow;
      let isOnline = false;
      let rateRx = 0;
      let rateTx = 0;
      let service =
        member.memberType === "ppoe"
          ? "pppoe"
          : member.memberType === "hotspot"
          ? "hotspot"
          : "static";

      let findMember;
      if (member.memberType === "hotspot" || member.memberType === "ppoe") {
        findMember = queueMap[`${service}-${member.username}`];
      } else {
        findMember = queMapIp[member.username];
      }

      if (findMember) {
        rxNow = findMember.rxBytes;
        txNow = findMember.txBytes;
        totalNow = findMember.totalBytes;
        rateRx = findMember.rateRx || 0;
        rateTx = findMember.rateTx || 0;
        ipAddress = findMember.ips.values().next().value;
        rawData = findMember.raws;
        isOnline = true;
      }

      if (member.member_bandwidth_logs.length > 0) {
        const lastLog = member.member_bandwidth_logs[0];

        const lastCounterRx = Number(lastLog.lastRxBytes || 0);
        const lastCounterTx = Number(lastLog.lastTxBytes || 0);

        const deltaRx = rxNow - lastCounterRx;
        const deltaTx = txNow - lastCounterTx;

        const safeDeltaRx = deltaRx > 0 ? deltaRx : 0;
        const safeDeltaTx = deltaTx > 0 ? deltaTx : 0;

        rxBytes = Number(lastLog.rxBytes || 0) + safeDeltaRx;
        txBytes = Number(lastLog.txBytes || 0) + safeDeltaTx;
        totalBytes = rxBytes + txBytes;

        lastRxBytes = rxNow;
        lastTxBytes = txNow;
        lastTotalBytes = safeDeltaRx + safeDeltaTx;
      } else {
        lastRxBytes = rxNow;
        lastTxBytes = txNow;
        lastTotalBytes = 0;
        rxBytes = 0;
        txBytes = 0;
        totalBytes = 0;
      }

      logs.push({
        memberId: member.id,
        vendorMikrotikId: dataVendor.mikrotikId,
        memberType: member.memberType,
        routerIdentity: routerIdentity || null,
        username: member.username,
        ipAddress,
        uptimeSec,
        rxBytes,
        txBytes,
        totalBytes,
        lastRxBytes,
        lastTxBytes,
        lastTotalBytes,
        rateRx,
        rateTx,
        rawData,
        isOnline,
      });
    }

    // console.log(logs, "ready to save");
    // simpan ke DB
    await MemberBandwidthLog.bulkCreate(logs);

    // run alert engine jika perlu
    runMemberAlertEngine(logs, dataVendor.vendorId);

    return res.json({
      success: true,
      inserted: logs.length,
    });
  } catch (error) {
    console.error("receiveDataQueues error:", error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

function parseUniqueName(name) {
  if (!name) return "";

  return name
    .replace(/^<|>$/g, "") // buang < dan >
    .replace(/-\d+$/, ""); // buang -1, -2, -10 di belakang
}

function normalizeQueueName(name) {
  if (!name) return "";

  return name
    .replace(/^<|>$/g, "") // buang < dan >
    .replace(/-\d+$/, ""); // buang -1, -2, -10 di belakang
}

function getServiceType(name) {
  if (!name) return "static";

  const clean = normalizeQueueName(name).toLowerCase();

  if (clean.startsWith("hotspot-")) return "hotspot";
  if (clean.startsWith("pppoe-")) return "pppoe";
  if (clean.startsWith("static-")) return "static";

  return "static"; // default fallback
}

function parseUptimeToSec(uptime) {
  if (!uptime) return 0;

  // kalau sudah number (misal dari DB atau API lain)
  if (typeof uptime === "number") {
    return uptime;
  }

  if (typeof uptime !== "string") return 0;

  let total = 0;
  let str = uptime.toLowerCase();

  // =========================
  // 1d02:10:05  or 2d
  // =========================
  const dayMatch = str.match(/(\d+)d/);
  if (dayMatch) {
    total += parseInt(dayMatch[1], 10) * 86400;
    str = str.replace(dayMatch[0], "");
  }

  // =========================
  // HH:MM:SS or MM:SS
  // =========================
  if (str.includes(":")) {
    const parts = str.split(":").map((v) => parseInt(v, 10) || 0);

    if (parts.length === 3) {
      total += parts[0] * 3600;
      total += parts[1] * 60;
      total += parts[2];
    } else if (parts.length === 2) {
      total += parts[0] * 60;
      total += parts[1];
    }

    return total;
  }

  // =========================
  // 1h2m3s / 58m27s / 30s
  // =========================
  const h = str.match(/(\d+)h/);
  const m = str.match(/(\d+)m/);
  const s = str.match(/(\d+)s/);

  if (h) total += parseInt(h[1], 10) * 3600;
  if (m) total += parseInt(m[1], 10) * 60;
  if (s) total += parseInt(s[1], 10);

  return total;
}

const upsertMemberSession = async ({
  member,
  memberType,
  sessionKey,
  sessionId,
  ipAddress,
  macAddress,
  uptime,
  rxBytes = 0,
  txBytes = 0,
}) => {
  try {
    if (!member || !sessionId) return;
    await MemberSession.upsert({
      memberId: member.id,
      memberType,
      sessionKey,
      sessionId,
      username: member.username,
      ipAddress,
      uptime,
      macAddress,
      rxBytes,
      txBytes,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
  }
};

export const cleanupHotspotSessions = async ({ memberId, activeIp = [] }) => {
  console.log("ini masuk hapus");
  await MemberSession.destroy({
    where: {
      memberId,
      memberType: "hotspot",
      ipAddress: {
        [Op.notIn]: activeIp,
      },
    },
  });
};
