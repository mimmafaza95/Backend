import { Op } from "sequelize";
import { decryptSession } from "../../helper/HelperAll.js";
import Member from "../../models/Member.js";
import MemberBandwidthLog from "../../models/MemberBandwidthLog.js";
import MemberSession from "../../models/MemberSession.js";
import { runMemberAlertEngine } from "../../helper/EngineAlert.js";
export const receiveDataQueues = async (req, res) => {
    const authHeader = req.headers['authorization'];

    try {
        if (!authHeader) {
            return res.status(401).json({
                success: false,
                message: 'Authorization header missing'
            });
        }
        // return res.json(authHeader)
        const { queues = [], hotspot = [], pppoe = [], routerIdentity = null } = req.body;
       
        const dataVendor = JSON.parse(decryptSession(authHeader));
        // =========================
        // LOAD ALL MEMBERS (SOURCE OF TRUTH)
        // =========================
        const allMembers = await Member.findAll({
            where: { vendorId: dataVendor.vendorId },
            attributes: ['id', 'username', 'memberType']
        });

        // =========================
        // LOAD ALL SESSIONS (ONCE)
        // =========================
        const allSessions = await MemberSession.findAll({
            attributes: ['memberId', 'ipAddress', 'uptime'],
            include: {
                model: Member,
                where: {
                    vendorId: dataVendor.vendorId,
                }
            }
        });

        const sessionByMemberId = {};
        for (const s of allSessions) {
            sessionByMemberId[s.memberId] = s;
        }

        // =========================
        // BUILD ACTIVE MAPS
        // =========================
        const pppoeMap = {};
        for (const p of pppoe) {
            if (p.name) pppoeMap[p.name] = p;
        }

        const hotspotMap = {};
        for (const h of hotspot) {
            if (h.user) hotspotMap[h.user] = h;
        }

        const queueMap = {};
        for (const q of queues) {
            if (!q.target || !q.bytes) continue;

            const ip = q.target.split('/')[0];
            const [rx, tx] = q.bytes.split('/').map(v => parseInt(v || 0));

            if (isNaN(rx) || isNaN(tx)) continue;

            queueMap[ip] = {
                rxBytes: rx,
                txBytes: tx,
                totalBytes: rx + tx,
                raw: q
            };
        }

        // =========================
        // MAIN LOOP (BASED ON MEMBER)
        // =========================
        const logs = [];
        const onlineIds = [];
        const offlineIds = [];

        for (const member of allMembers) {
            let isOnline = false;
            let ipAddress = null;
            let macAddress = null;
            let uptimeSec = 0;
            let rxBytes = 0;
            let txBytes = 0;
            let totalBytes = 0;
            let rawData = {};
            let source = null;
            let sessionCount = null;

            const session = sessionByMemberId[member.id];

            // =========================
            // PPPoE
            // =========================
            if (member.memberType === 'ppoe') {
                const p = pppoeMap[member.username];
                const session = sessionByMemberId[member.id];
                source = 'ppp';

                // ambil IP dari session dulu (fallback)
                const ip = p?.address || session?.ipAddress || null;

                const traffic = ip ? queueMap[ip] : null;

                if (traffic) {
                    rxBytes = traffic.rxBytes;
                    txBytes = traffic.txBytes;
                    totalBytes = traffic.totalBytes;
                    ipAddress = ip;
                }

                if (p) {
                    isOnline = true;
                    uptimeSec = parseUptimeToSec(p.uptime) || 0;
                } else {
                    isOnline = false;
                    source = 'queue'; // offline but has queue
                }

                rawData = {
                    pppoe: p || null,
                    queue: traffic?.raw || null
                };
            }


            // =========================
            // HOTSPOT
            // =========================
            if (member.memberType === 'hotspot') {
                const h = hotspotMap[member.username];
                const session = sessionByMemberId[member.id];
                source = 'hotspot';


                // =========================
                // IP RESOLUTION (QUEUE FIRST, ACTIVE SECOND)
                // =========================
                const ip = h?.address || session?.ipAddress || null;
                ipAddress = ip;

                // =========================
                // QUEUE (TRAFFIC)
                // =========================
                const traffic = ip ? queueMap[ip] : null;

                if (traffic) {
                    rxBytes = traffic.rxBytes;
                    txBytes = traffic.txBytes;
                    totalBytes = traffic.totalBytes;
                } else {
                    rxBytes = 0;
                    txBytes = 0;
                    totalBytes = 0;
                }

                // =========================
                // ACTIVE HOTSPOT (STATUS)
                // =========================
                if (h) {
                    isOnline = true;
                    macAddress = h.mac || null;
                    sessionCount = parseInt(h.session || 1);
                    uptimeSec = parseUptimeToSec(h.uptime) || 0;

                    onlineIds.push(member.id);
                } else {
                    isOnline = false;
                    macAddress = null;
                    sessionCount = null;
                    uptimeSec = parseUptimeToSec(session?.uptime) || 0;

                    offlineIds.push(member.id);
                }

                // =========================
                // RAW DATA
                // =========================
                rawData = {
                    hotspot: h || null,
                    queue: traffic?.raw || null
                };
            }


            // =========================
            // STATIC
            // =========================
            if (member.memberType === 'static') {
                const ip = member.username; // asumsi username = IP
                const traffic = queueMap[ip];

                source = 'queue';
                ipAddress = ip;
                uptimeSec = parseUptimeToSec(session?.uptime) || 0;

                if (traffic) {
                    rxBytes = traffic.rxBytes;
                    txBytes = traffic.txBytes;
                    totalBytes = traffic.totalBytes;

                    rawData = {
                        queue: traffic.raw || null
                    };

                    isOnline = true;
                    onlineIds.push(member.id);
                } else {
                    // queue tidak ada = offline
                    rxBytes = 0;
                    txBytes = 0;
                    totalBytes = 0;

                    rawData = {
                        queue: null
                    };

                    isOnline = false;
                    offlineIds.push(member.id);
                }
            }


            // =========================
            // PUSH LOG (ONLINE & OFFLINE)
            // =========================
            logs.push({
                memberId: member.id,
                vendorMikrotikId: dataVendor.mikrotikId,
                memberType: member.memberType,
                routerIdentity: routerIdentity || null,
                source,
                username: member.username,
                ipAddress,
                macAddress,
                sessionCount,
                uptimeSec,
                rxBytes,
                txBytes,
                totalBytes,
                rateRx: null,
                rateTx: null,
                isOnline,
                rawData
            });
        }

        // console.log('READY TO INSERT:', logs);
        // console.log(onlineIds, offlineIds ,'READY TO INSERT');

        await Member.update(
            { isConnected: true },
            {
                where: {
                    id: {
                        [Op.in]: onlineIds
                    }
                }
            }
        );

        await Member.update(
            { isConnected: false },
            {
                where: {
                    id: {
                        [Op.in]: offlineIds
                    }
                }
            }
        );

        // =========================
        // SAVE
        // =========================

        await MemberBandwidthLog.bulkCreate(logs);
        runMemberAlertEngine(logs, dataVendor.vendorId);

        return res.json({
            success: true,
            inserted: logs.length
        });

    } catch (error) {
        console.error('receiveDataQueues error:', error);
        return res.status(500).json({
            success: false,
            message: error.toString()
        });
    }
};



function parseUptimeToSec(uptime) {
    if (!uptime) return 0;

    // kalau sudah number (misal dari DB atau API lain)
    if (typeof uptime === 'number') {
        return uptime;
    }

    if (typeof uptime !== 'string') return 0;

    let total = 0;
    let str = uptime.toLowerCase();

    // =========================
    // 1d02:10:05  or 2d
    // =========================
    const dayMatch = str.match(/(\d+)d/);
    if (dayMatch) {
        total += parseInt(dayMatch[1], 10) * 86400;
        str = str.replace(dayMatch[0], '');
    }

    // =========================
    // HH:MM:SS or MM:SS
    // =========================
    if (str.includes(':')) {
        const parts = str.split(':').map(v => parseInt(v, 10) || 0);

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


