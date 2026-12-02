import { Op } from "sequelize";
import { decryptSession } from "../../helper/HelperAll.js";
import Member from "../../models/Member.js";
import MemberBandwidthLog from "../../models/MemberBandwidthLog.js";
import MemberSession from "../../models/MemberSession.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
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

/** ===============================
 * POLLING BUFFER SYSTEM
 *
 * Problem: MikroTik sends queue data in batches of 30.
 * When a member has multiple dynamic queues (multi-device),
 * queue entries can split across batches. This causes
 * oscillating lastRxBytes values and inflated bandwidth deltas.
 *
 * Solution: Buffer all partial batches, then process them
 * all at once after a debounce timer. This ensures all queue
 * entries for a member are properly merged before delta
 * calculation.
 ================================= */
const pollingBuffers = new Map();
const BUFFER_DEBOUNCE_MS = 15_000; // Process 15 seconds after last batch

// Cleanup stale buffers every 5 minutes (safety net)
setInterval(
  () => {
    const now = Date.now();
    for (const [key, buf] of pollingBuffers.entries()) {
      if (now - buf.startedAt > 5 * 60 * 1000) {
        if (buf.timer) clearTimeout(buf.timer);
        pollingBuffers.delete(key);
        console.warn(`[QUEUE BUFFER] Cleaned up stale buffer for ${key}`);
      }
    }
  },
  5 * 60 * 1000,
);

/**
 * HTTP endpoint: receives queue data from MikroTik scheduler.
 * Buffers partial batches and processes them after all batches arrive.
 */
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
    const decrypted = decryptSession(authHeader);
    let dataVendor = null;
    try {
      dataVendor = decrypted ? JSON.parse(decrypted) : null;
    } catch {
      dataVendor = null;
    }
    if (!dataVendor?.mikrotikId) {
      return res.status(401).json({
        success: false,
        message: "Token tidak valid",
      });
    }
    // Satu buffer per router fisik (token ISP dipakai semua pemakai router —
    // clone mitra tidak punya script sendiri) agar batch tidak dobel.
    const bufferKey = String(dataVendor.mikrotikId);

    // Initialize buffer if needed
    if (!pollingBuffers.has(bufferKey)) {
      pollingBuffers.set(bufferKey, {
        queues: [],
        routerIdentity: null,
        dataVendor,
        timer: null,
        startedAt: Date.now(),
      });
    }

    const buffer = pollingBuffers.get(bufferKey);
    buffer.queues.push(...queues);
    buffer.routerIdentity = routerIdentity || buffer.routerIdentity;

    // Reset debounce timer
    if (buffer.timer) clearTimeout(buffer.timer);

    buffer.timer = setTimeout(async () => {
      try {
        const buf = pollingBuffers.get(bufferKey);
        if (!buf) return;
        pollingBuffers.delete(bufferKey);

        const count = await processAllQueues({
          queues: buf.queues,
          routerIdentity: buf.routerIdentity,
          dataVendor: buf.dataVendor,
        });
        console.log(
          `[QUEUE BUFFER] Processed ${count} logs for router ${buf.dataVendor.mikrotikId} (${buf.dataVendor.vendorId})`,
        );
      } catch (err) {
        console.error("[QUEUE BUFFER] Processing error:", err);
      }
    }, BUFFER_DEBOUNCE_MS);

    return res.json({
      success: true,
      buffered: queues.length,
      totalBuffered: buffer.queues.length,
    });
  } catch (error) {
    console.error("receiveDataQueues error:", error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Process ALL accumulated queue data for one complete polling cycle.
 * Called after the debounce timer fires (all batches received).
 * is_partial is effectively false here since we have ALL the data.
 */
async function processAllQueues({ queues, routerIdentity, dataVendor }) {
  // === EXPAND ROUTER FISIK ===
  // Token script = milik ISP (clone mitra tidak menanam script). Data queue
  // dari router berisi SEMUA pelanggan di router itu, jadi proses juga member
  // milik vendor lain yang memakai router yang sama (row clone via
  // sourceMikrotikId / vendor yang menunjuk row asal langsung).
  const baseRow = await VendorMikrotik.findOne({
    where: { id: dataVendor.mikrotikId },
  });
  const physicalId = baseRow
    ? baseRow.sourceMikrotikId || baseRow.id
    : dataVendor.mikrotikId;

  const physRows = await VendorMikrotik.findAll({
    where: { [Op.or]: [{ id: physicalId }, { sourceMikrotikId: physicalId }] },
    attributes: ["id"],
    raw: true,
  });
  const rowIds = physRows.map((r) => r.id);

  const sharedVendors = rowIds.length
    ? await Vendor.findAll({
        where: { vendorMikrotikId: { [Op.in]: rowIds } },
        attributes: ["id", "vendorMikrotikId"],
        raw: true,
      })
    : [];

  // vendorId -> row mikrotik milik vendor itu (log ditandai per row sendiri
  // agar filter dashboard (mikrotikAccessList / scope mitra) tetap cocok).
  const vendorRowMap = new Map(sharedVendors.map((v) => [v.id, v.vendorMikrotikId]));
  let vendorIds = sharedVendors.map((v) => v.id);
  if (!vendorIds.length && dataVendor.vendorId) {
    vendorIds = [dataVendor.vendorId];
  }

  const allMembers = await Member.findAll({
    where: { vendorId: { [Op.in]: vendorIds } },
    attributes: ["id", "username", "memberType", "vendorId"],
    include: {
      model: MemberBandwidthLog,
      attributes: [
        "rxBytes",
        "txBytes",
        "lastRxBytes",
        "lastTxBytes",
        "isOnline",
      ],
      limit: 1,
      order: [["createdAt", "DESC"]],
    },
  });

  /** ===============================
   * BUILD QUEUE MAP (from ALL accumulated queues)
   ================================= */
  const queueMap = {};
  const queueMapIp = {};

  for (const q of queues) {
    // Support both long and short keys
    const name = q.n || q.name;
    const target = q.t || q.target;
    const bytes = q.b || q.bytes;
    const rate = q.r || q.rate;

    if (!target || !bytes || !name) continue;

    const ip = target.split("/")[0];
    const baseName = normalizeQueueName(name);
    const uniqueName = parseUniqueName(name);
    const service = getServiceType(name);

    const [rx, tx] = bytes.split("/").map((v) => Number(v || 0));
    // Handle single value (e.g. from Queue Tree)
    const finalRx = rx || 0;
    const finalTx = tx !== undefined ? tx : finalRx; // if tx is missing, use rx (for single counter queues)

    if (isNaN(finalRx) || isNaN(finalTx)) continue;

    let rateRx = 0,
      rateTx = 0;
    if (rate) {
      const [rRx, rTx] = rate.split("/");
      rateRx = parseRateToBps(rRx);
      rateTx = rTx !== undefined ? parseRateToBps(rTx) : rateRx;
    }

    if (!queueMap[uniqueName]) {
      queueMap[uniqueName] = {
        rxBytes: 0,
        txBytes: 0,
        rateRx: 0,
        rateTx: 0,
        ips: new Set(),
        raws: [],
        service,
        name: baseName,
      };
    }

    if (!queueMapIp[ip]) {
      queueMapIp[ip] = {
        rxBytes: 0,
        txBytes: 0,
        rateRx: 0,
        rateTx: 0,
        ips: new Set(),
        raws: [],
        service,
        name: baseName,
      };
    }

    queueMap[uniqueName].rxBytes += finalRx;
    queueMap[uniqueName].txBytes += finalTx;
    queueMap[uniqueName].rateRx = Math.max(queueMap[uniqueName].rateRx, rateRx);
    queueMap[uniqueName].rateTx = Math.max(queueMap[uniqueName].rateTx, rateTx);
    queueMap[uniqueName].ips.add(ip);
    queueMap[uniqueName].raws.push(q);

    queueMapIp[ip].rxBytes += finalRx;
    queueMapIp[ip].txBytes += finalTx;
    queueMapIp[ip].rateRx = Math.max(queueMapIp[ip].rateRx, rateRx);
    queueMapIp[ip].rateTx = Math.max(queueMapIp[ip].rateTx, rateTx);
    queueMapIp[ip].ips.add(ip);
    queueMapIp[ip].raws.push(q);
  }

  /** ===============================
   * BUILD LOGS
   * is_partial = false (we have ALL data now)
   ================================= */
  const logs = [];
  // Dipisah dari `logs` (log = atribut model saja) untuk grouping alert engine
  // per vendor — alert config berbeda per perusahaan.
  const entries = [];

  for (const member of allMembers) {
    const lastLog =
      member.member_bandwidth_logs.length > 0
        ? member.member_bandwidth_logs[0]
        : null;

    let rxNow = 0;
    let txNow = 0;
    let rateRx = 0;
    let rateTx = 0;
    let ipAddress = null;
    let rawData = [];
    let isOnline = false;

    const service =
      member.memberType === "ppoe"
        ? "pppoe"
        : member.memberType === "hotspot"
          ? "hotspot"
          : "static";

    // Improved lookup: try with prefix and without prefix
    const findMember =
      service === "static"
        ? queueMapIp[member.username]
        : queueMap[`${service}-${member.username}`] ||
          queueMap[member.username];

    if (findMember) {
      rxNow = findMember.rxBytes;
      txNow = findMember.txBytes;
      rateRx = findMember.rateRx;
      rateTx = findMember.rateTx;
      ipAddress = findMember.ips.values().next().value;
      rawData = findMember.raws;
      isOnline = true;
    } else {
      // Prevent database bloat: don't write another offline log if they were already offline
      if (lastLog && !lastLog.isOnline) continue;

      // CRITICAL FIX: If member is not found (offline or missed poll),
      // we use the last known cumulative bytes from the database.
      // This prevents the 'lastRxBytes' from resetting to 0, which caused
      // huge traffic spikes when the member was eventually found again.
      rxNow = lastLog ? Number(lastLog.lastRxBytes || 0) : 0;
      txNow = lastLog ? Number(lastLog.lastTxBytes || 0) : 0;
      isOnline = false;
    }

    let rxBytes = 0;
    let txBytes = 0;
    let usageRx = 0;
    let usageTx = 0;

    let lastRxBytes = rxNow;
    let lastTxBytes = txNow;
    let lastTotalBytes = rxNow + txNow;

    if (lastLog) {
      // Calculate delta since last poll
      const deltaRx = rxNow - Number(lastLog.lastRxBytes || 0);
      const deltaTx = txNow - Number(lastLog.lastTxBytes || 0);

      // Only record positive usage when online.
      // If delta is negative (router reset), safeRx becomes 0.
      const safeRx = deltaRx > 0 && isOnline ? deltaRx : 0;
      const safeTx = deltaTx > 0 && isOnline ? deltaTx : 0;

      rxBytes = Number(lastLog.rxBytes || 0) + safeRx;
      txBytes = Number(lastLog.txBytes || 0) + safeTx;

      usageRx = safeRx;
      usageTx = safeTx;
    } else {
      // First log for this member
      rxBytes = 0;
      txBytes = 0;
      usageRx = 0;
      usageTx = 0;
    }

    logs.push({
      memberId: member.id,
      vendorMikrotikId: vendorRowMap.get(member.vendorId) ?? dataVendor.mikrotikId,
      memberType: member.memberType,
      source: "queue",
      routerIdentity: routerIdentity || null,
      username: member.username,
      ipAddress,
      rxBytes,
      txBytes,
      totalBytes: rxBytes + txBytes,
      lastRxBytes,
      lastTxBytes,
      lastTotalBytes,
      usageRx,
      usageTx,
      rateRx,
      rateTx,
      rawData,
      isOnline,
    });
    entries.push({ log: logs[logs.length - 1], vendorId: member.vendorId });
  }

  await MemberBandwidthLog.bulkCreate(logs);

  // Alert engine dijalankan per vendor — MemberAlertConfig per perusahaan,
  // jadi log milik mitra harus dicek dengan config milik mitra itu.
  const logsByVendor = new Map();
  for (const entry of entries) {
    const list = logsByVendor.get(entry.vendorId);
    if (list) list.push(entry.log);
    else logsByVendor.set(entry.vendorId, [entry.log]);
  }
  for (const [vendorId, vendorLogs] of logsByVendor) {
    runMemberAlertEngine(vendorLogs, vendorId);
  }

  return logs.length;
}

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
