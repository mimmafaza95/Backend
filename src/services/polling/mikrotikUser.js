import OnlineUsers from "../../helper/UserOnline.js";
import pLimit from "p-limit";
import CompanyInformation from "../../models/CompanyInformation.js";
import { Op } from "sequelize";
import Vendor from "../../models/Vendor.js";
import { RouterOSAPI } from "node-routeros";
import { decryptData } from "../../helper/HelperAll.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import Member from "../../models/Member.js";
import MemberMonitoringConfig from "../../models/MemberMonitoringConfig.js";
import MemberBandwidthUsage from "../../models/MemberBandwidthUsage.js";

const POLL_INTERVAL = 60 * 60 * 1000;
let isPolling = false;
const limit = pLimit(5);

export const startPollingMikrotik = async () => {
  if (isPolling) return;
  isPolling = true;

  const startedAt = Date.now();
  console.log("[POLL] started");

  try {
    const { rows } = (await OnlineUsers.getListUser()) || [];

    const getCompany = await CompanyInformation.findAll({
      where: {
        userId: {
          [Op.in]: rows.map((item) => item.id),
        },
      },
      include: {
        model: MemberMonitoringConfig,
        where: {
          isActive: false,
        },
        required: false,
      },
    });

    const getListVendor = await Vendor.findAll({
      where: {
        companyInformationId: {
          [Op.in]: getCompany.map((item) => item.id),
        },
        vendorMikrotikId: { [Op.ne]: null },
      },
    });

    // Scope per vendor: pelanggan milik ISP dipolling dari sisi ISP,
    // pelanggan milik mitra dipolling saat mitra-nya online (polling sendiri).
    const jobs = getListVendor.map((vendor) =>
      limit(() =>
        updateResourceMikrotik({
          mikrotikId: vendor.vendorMikrotikId,
          vendorId: vendor.id,
        }),
      ),
    );

    await Promise.allSettled(jobs);
  } catch (e) {
    console.error("[POLL] error", e);
  } finally {
    isPolling = false;
  }

  const duration = Date.now() - startedAt;
  setTimeout(startPollingMikrotik, Math.max(0, POLL_INTERVAL - duration));
};

const cleanResponse = (data) => {
  if (!Array.isArray(data)) return [];

  return data.filter(
    (item) => item && item["!re"] !== "!empty" && item["!done"] !== true,
  );
};

export const updateResourceMikrotik = async ({
  mikrotikId,
  vendorId,
  timeout,
}) => {
  let client;

  try {
    const mikrotik = await VendorMikrotik.findOne({
      where: { id: mikrotikId },
    });

    if (!mikrotik) {
      console.warn(`[POLL] Mikrotik ${mikrotikId} not found`);
      return { mikrotikId, success: false };
    }

    // Scope per vendor: hanya member milik vendor terkait yang diproses.
    // Pelanggan mitra (row clone milik mitra) dipolling/di-reload dari sisi
    // mitra; row asal (milik ISP) → pelanggan ISP.
    let vendorIds = [];
    if (vendorId) {
      vendorIds = [Number(vendorId)];
    } else {
      const rowVendors = await Vendor.findAll({
        where: { vendorMikrotikId: mikrotikId },
        attributes: ["id"],
        raw: true,
      });
      vendorIds = rowVendors.map((v) => v.id);
    }

    client = new RouterOSAPI({
      host: decryptData(mikrotik.host),
      port: Number(decryptData(mikrotik.port)) || 8728,
      user: decryptData(mikrotik.username),
      password: decryptData(mikrotik.password),
      timeout: timeout || 15000,
      keepalive: false,
    });

    await client.connect();

    const getMemberAll = await Member.findAll({
      where: {
        vendorId: { [Op.in]: vendorIds },
      },
      attributes: ["id", "username", "memberType"],
      raw: true,
    });

    const activeTypes = [...new Set(getMemberAll.map((m) => m.memberType))];

    if (activeTypes.includes("hotspot")) {
      let hsActive = [];
      try {
        const hotspotUser = cleanResponse(
          await client.write("/ip/hotspot/user/print"),
        );
        const hs = await client.write("/ip/hotspot/active/print");
        hsActive = [
          ...new Set(
            cleanResponse(hs)
              .map((item) => item["user"])
              .filter(Boolean),
          ),
        ];
        await updateDataMember({
          listUsername: hsActive,
          vendorIds,
          memberType: "hotspot",
        });

        // Save bandwidth usage for hotspot users
        await saveBandwidthUsage({
          members: getMemberAll.filter((m) => m.memberType === "hotspot"),
          mikrotikData: hotspotUser,
          memberType: "hotspot",
        });
      } catch (error) {
        console.log(error);
      }
    }

    if (activeTypes.includes("ppoe")) {
      try {
        const pppActive = cleanResponse(
          await client.write("/ppp/active/print"),
        );

        // Get interface stats - PPPoE interfaces usually named <pppoe-username>
        const interfaceStats = cleanResponse(
          await client.write("/interface/print", ["=stats="]),
        );
        console.log(pppActive.map((item) => item["name"]).length, "ini dia");
        await updateDataMember({
          listUsername: pppActive.map((item) => item["name"]),
          vendorIds,
          memberType: "ppoe",
        });

        // Save bandwidth usage for PPPoE users (from interface stats)
        await saveBandwidthUsage({
          members: getMemberAll.filter((m) => m.memberType === "ppoe"),
          mikrotikData: { pppActive, interfaceStats },
          memberType: "ppoe",
        });
      } catch (error) {
        console.error("[PPPOE POLLING ERROR]", error);
      }
    }

    if (activeTypes.includes("static")) {
      const limitStatic = pLimit(5);
      let onlineStatic = [];
      const getQueues = cleanResponse(
        await client.write("/queue/simple/print", [
          "=stats=yes",
          "?dynamic=false",
        ]),
      );
      const getArp = cleanResponse(await client.write("/ip/arp/print"));
      const getQueueTree = cleanResponse(
        await client.write("/queue/tree/print", ["=stats=yes"]),
      );
      try {
        const results = await Promise.all(
          getMemberAll
            .filter((val) => val.memberType == "static")
            .map((member) =>
              limitStatic(async () => {
                try {
                  if (!member.username) return null;

                  // 1. Cek di Simple Queue (sumber utama untuk static)
                  let findAddress = getQueues.find((val) => {
                    const targetIp = val.target
                      ? val.target.split("/")[0]
                      : null;
                    return (
                      targetIp === member.username ||
                      val.name === member.username
                    );
                  });

                  if (findAddress) {
                    const { rx, tx } = parseQueueBytes(findAddress.bytes);
                    if (rx + tx > 0) return member.username;
                  }

                  // 2. Cek di Queue Tree (Jika pakai Mangle + Queue Tree)
                  const inTree = getQueueTree.find((t) =>
                    t.name.includes(member.username),
                  );

                  if (inTree) {
                    return member.username;
                  }

                  // ARP hanya menandakan perangkat pernah muncul di jaringan,
                  // bukan jaminan layanan masih aktif. Queue adalah syarat mutlak.
                  return false;
                } catch (error) {
                  console.log(error);
                  return null;
                }
              }),
            ),
        );

        onlineStatic = results.filter(Boolean);

        await updateDataMember({
          listUsername: onlineStatic,
          vendorIds,
          memberType: "static",
        });

        // Save bandwidth usage for static users (from queue data)
        await saveBandwidthUsage({
          members: getMemberAll.filter((m) => m.memberType === "static"),
          mikrotikData: { getQueues, getQueueTree }, // Kirim dua-duanya
          memberType: "static",
        });
      } catch (error) {
        console.log("[STATIC POLLING ERROR]", error);
      }
    }

    await VendorMikrotik.update(
      {
        isActive: true,
      },
      {
        where: {
          id: mikrotikId,
        },
      },
    );

    return {
      mikrotikId,
      success: true,
    };
  } catch (e) {
    await VendorMikrotik.update(
      {
        isActive: false,
      },
      {
        where: {
          id: mikrotikId,
        },
      },
    );
    console.error(`[POLL] Mikrotik ${mikrotikId} fatal`, e);
    return { mikrotikId, success: false };
  } finally {
    if (client) {
      try {
        await client.close();
      } catch {}
    }
  }
};

const updateDataMember = async (req) => {
  const { listUsername, vendorIds = [], memberType } = req;

  await Member.update(
    {
      isConnected: true,
    },
    {
      where: {
        memberType,
        vendorId: { [Op.in]: vendorIds },
        username: {
          [Op.in]: listUsername,
        },
      },
    },
  );

  await Member.update(
    {
      isConnected: false,
    },
    {
      where: {
        memberType,
        vendorId: { [Op.in]: vendorIds },
        username: {
          [Op.notIn]: listUsername,
        },
      },
    },
  );
};

const parseQueueBytes = (bytes = "") => {
  if (!bytes.includes("/")) return { rx: 0, tx: 0 };

  const [rx, tx] = bytes.split("/").map((v) => Number(v) || 0);
  return { rx, tx };
};

/**
 * Parse MikroTik uptime format (e.g., "1w2d3h4m5s", "2d5h", "3h15m") to seconds
 */
const parseUptime = (uptime = "") => {
  if (!uptime || typeof uptime !== "string") return 0;

  let totalSeconds = 0;
  const patterns = [
    { regex: /(\d+)w/gi, multiplier: 7 * 24 * 60 * 60 }, // weeks
    { regex: /(\d+)d/gi, multiplier: 24 * 60 * 60 }, // days
    { regex: /(\d+)h/gi, multiplier: 60 * 60 }, // hours
    { regex: /(\d+)m(?!s)/gi, multiplier: 60 }, // minutes (not ms)
    { regex: /(\d+)s/gi, multiplier: 1 }, // seconds
  ];

  for (const { regex, multiplier } of patterns) {
    const match = uptime.match(regex);
    if (match) {
      for (const m of match) {
        const value = parseInt(m) || 0;
        totalSeconds += value * multiplier;
      }
    }
  }

  return totalSeconds;
};

/**
 * Parse bytes from MikroTik format (can be number or string)
 */
const parseBytes = (value) => {
  if (typeof value === "number") return value;
  if (typeof value === "string") return parseInt(value) || 0;
  return 0;
};

/**
 * Parse rate from MikroTik format (e.g., "1024/2048" -> { rateRx: 1024, rateTx: 2048 })
 */
const parseRate = (rate = "") => {
  if (!rate || !rate.includes("/")) return { rateRx: 0, rateTx: 0 };
  const [rateRx, rateTx] = rate.split("/").map((v) => Number(v) || 0);
  return { rateRx, rateTx };
};

const saveBandwidthUsage = async ({ members, mikrotikData, memberType }) => {
  try {
    if (!members || !mikrotikData || members.length === 0) return;

    const usageRecords = [];

    for (const member of members) {
      let usageData = null;

      if (memberType === "hotspot") {
        // For hotspot: match by 'name' field in hotspot user data
        // Fields available: bytes-in, bytes-out, uptime
        const userData = mikrotikData.find((u) => u.name === member.username);
        if (userData) {
          usageData = {
            memberId: member.id,
            memberType: "hotspot",
            uptimeSec: parseUptime(userData.uptime),
            // Perspektif User: RX = Download (Data Out dari MikroTik), TX = Upload (Data In ke MikroTik)
            rxBytes: parseBytes(userData["bytes-out"]),
            txBytes: parseBytes(userData["bytes-in"]),
            totalBytes:
              parseBytes(userData["bytes-in"]) +
              parseBytes(userData["bytes-out"]),
            rateRx: null,
            rateTx: null,
          };
        }
      } else if (memberType === "ppoe") {
        // For PPPoE: data comes from /ppp/active/print and /interface/print
        const { pppActive = [], interfaceStats = [] } = mikrotikData || {};

        const activeData = pppActive.find((u) => u.name === member.username);

        // PPPoE dynamic interfaces are named <pppoe-username>
        const interfaceData = interfaceStats.find(
          (i) =>
            i.name === `<pppoe-${member.username}>` ||
            i.name === member.username,
        );

        if (interfaceData) {
          // Perspektif User: RX = Download (TX interface), TX = Upload (RX interface)
          const upload = parseBytes(interfaceData["rx-byte"]);
          const download = parseBytes(interfaceData["tx-byte"]);

          usageData = {
            memberId: member.id,
            memberType: "ppoe",
            uptimeSec: activeData ? parseUptime(activeData.uptime) : 0,
            rxBytes: download,
            txBytes: upload,
            totalBytes: upload + download,
            rateRx: null,
            rateTx: null,
          };
        }
      } else if (memberType === "static") {
        // For static: data comes from /queue/simple/print or /queue/tree/print
        const { getQueues = [], getQueueTree = [] } = mikrotikData || {};

        // Cari di Simple Queue dulu
        let queueData = getQueues.find((q) => {
          const targetIp = q.target ? q.target.split("/")[0] : null;
          return targetIp === member.username || q.name === member.username;
        });

        let isTree = false;
        if (!queueData) {
          queueData = getQueueTree.find((t) =>
            t.name.includes(member.username),
          );
          if (queueData) isTree = true;
        }

        if (queueData) {
          let rx, tx, rateRx, rateTx;

          if (isTree) {
            // Queue Tree: Format statistiknya tunggal (biasanya TX/Download)
            rx = 0;
            tx = parseBytes(queueData.bytes);
            rateRx = 0;
            rateTx = parseBytes(queueData.rate); // Rate di tree biasanya angka tunggal (bps)
          } else {
            // Simple Queue: Format "rx/tx"
            const bytesParsed = parseQueueBytes(queueData.bytes || "");
            const rateParsed = parseRate(queueData.rate || "");
            rx = bytesParsed.rx;
            tx = bytesParsed.tx;
            rateRx = rateParsed.rateRx;
            rateTx = rateParsed.rateTx;
          }

          if (usageData) {
            // Perspektif User: RX = Download, TX = Upload
            // MikroTik Simple Queue format: Upload/Download
            usageData.rxBytes = tx; // Part 2 is Download
            usageData.txBytes = rx; // Part 1 is Upload
            usageData.totalBytes = rx + tx;
          }
        }
      }

      if (usageData) {
        // Double check mapping for static rates if available
        if (memberType === "static" && usageData.rateRx !== undefined) {
          const rRx = usageData.rateRx; // ini sebenarnya upload speed dari mikrotik
          const rTx = usageData.rateTx; // ini sebenarnya download speed dari mikrotik
          usageData.rateRx = rTx; // Download Speed
          usageData.rateTx = rRx; // Upload Speed
        }
        usageRecords.push(usageData);
      }
    }

    // Use upsert to ensure only 1 record per member (atomic operation)
    if (usageRecords.length > 0) {
      let createdCount = 0;
      let updatedCount = 0;

      // Process sequentially to avoid race conditions
      for (const usageData of usageRecords) {
        try {
          // First check if record exists
          const existing = await MemberBandwidthUsage.findOne({
            where: { memberId: usageData.memberId },
          });

          if (existing) {
            // Update existing record - replace with new values (not accumulate)
            await existing.update({
              memberType: usageData.memberType,
              uptimeSec: usageData.uptimeSec,
              rxBytes: usageData.rxBytes,
              txBytes: usageData.txBytes,
              totalBytes: usageData.totalBytes,
              rateRx: usageData.rateRx,
              rateTx: usageData.rateTx,
            });
            updatedCount++;
          } else {
            // Create new record using upsert for atomic operation
            await MemberBandwidthUsage.upsert(usageData, {
              conflictFields: ["memberId"],
            });
            createdCount++;
          }
        } catch (err) {
          // If duplicate key error, just update instead
          if (err.name === "SequelizeUniqueConstraintError") {
            await MemberBandwidthUsage.update(usageData, {
              where: { memberId: usageData.memberId },
            });
            updatedCount++;
          } else {
            console.error(
              `[BANDWIDTH] Error for member ${usageData.memberId}:`,
              err.message,
            );
          }
        }
      }

      console.log(
        `[BANDWIDTH] ${memberType}: ${createdCount} created, ${updatedCount} updated`,
      );
    }
  } catch (error) {
    console.error(
      `[BANDWIDTH ERROR] Failed to save ${memberType} usage:`,
      error,
    );
  }
};
