import MemberAlertConfig from '../models/MemberAlertConfig.js';
import MemberAlertMember from '../models/MemberAlertMember.js';
import MemberAlertLog from '../models/MemberAlertLog.js';
import MemberBandwidthLog from '../models/MemberBandwidthLog.js';
import { Op } from 'sequelize';
import Vendor from '../models/Vendor.js';
import CompanyInformation from '../models/CompanyInformation.js';
import MemberAlertRecipients from '../models/MemberAlertRecipients.js';

/**
 * MAIN ENGINE
 */
export const runMemberAlertEngine = async (logs, vendorId) => {
    const getVendor = await Vendor.findOne({
        where: { id: vendorId },
    });

    if (!getVendor) return;

    const alertConfigs = await MemberAlertConfig.findAll({
        where: {
            isActive: true,
            companyInformationId: getVendor.companyInformationId
        },
        include: [
            {
                model: MemberAlertMember,
                required: false,
                as: "members"
            },
            {
                model: MemberAlertRecipients,
                required: false
            }
        ]
    });

    if (!alertConfigs.length) return;

    for (const log of logs) {
        for (const config of alertConfigs) {
            try {
                // ================================
                // 1. SCOPE FILTER
                // ================================
                if (config.scope === 'member') {
                    const memberIds = config.members.map(m => m.memberId);
                    if (!memberIds.includes(log.memberId)) continue;
                }

                // ================================
                // 2. MEMBER TYPE FILTER
                // ================================
                if (config.memberType !== 'all' && config.memberType !== log.memberType) {
                    continue;
                }

                // ================================
                // 3. METRIC RESOLUTION
                // ================================
                const metricValue = resolveMetricValue(config.metric, log);
                if (metricValue === null || metricValue === undefined) continue;

                // ================================
                // 4. OPERATOR CHECK
                // ================================
                const isMatch = compareValue(
                    metricValue,
                    config.operator,
                    config.thresholdValue,
                    config.thresholdType
                );

                // ================================
                // 5. GET EXISTING ACTIVE ALERT
                // ================================
                const existingAlert = await MemberAlertLog.findOne({
                    where: {
                        memberId: log.memberId,
                        memberAlertConfigId: config.id,
                        status: {
                            [Op.in]: ['triggered', 'sent']
                        }
                    }
                });

                // ================================
                // 6. IF MATCH → TRIGGER
                // ================================
                if (isMatch) {

                    // duration check
                    if (config.thresholdType === 'duration' && config.durationSec) {
                        const durationOk = await checkDuration(log.memberId, config, log);
                        if (!durationOk) continue;
                    }

                    // cooldown check
                    const inCooldown = await checkCooldown(log.memberId, config.id, config.cooldownSec);
                    if (inCooldown) continue;

                    // only trigger if no active alert
                    if (!existingAlert) {
                        await triggerAlert(log, config, metricValue);
                    }

                } else {
                    // ================================
                    // 7. IF NOT MATCH → RESOLVE
                    // ================================
                    if (existingAlert) {
                        await existingAlert.update({
                            status: 'resolved',
                            resolvedAt: new Date()
                        });

                        console.log(`✅ RESOLVED: ${config.name} | ${log.username}`);
                    }
                }

            } catch (error) {
                console.error('Alert Engine Error:', error);
            }
        }
    }
};


const resolveMetricValue = (metric, log) => {
    switch (metric) {

        // =========================
        // TRAFFIC
        // =========================
        case 'rx':
            return Number(log.rxBytes || 0);

        case 'tx':
            return Number(log.txBytes || 0);

        case 'total':
            return Number(log.totalBytes || 0);

        // =========================
        // SESSION
        // =========================
        case 'session':
            return Number(log.sessionCount || 0);

        case 'uptime':
            return Number(log.uptimeSec || 0);

        case 'downtime':
            // offline = uptimeSec dianggap downtime, online = 0
            return log.isOnline ? 0 : Number(log.uptimeSec || 0);

        case 'status':
            // online = 1, offline = 0
            return log.isOnline ? 1 : 0;

        default:
            return null;
    }
};




const compareValue = (value, operator, threshold, thresholdType = 'absolute', baseValue = null) => {

    let compareTarget = threshold;

    if (thresholdType === 'percentage') {
        if (!baseValue || baseValue === 0) return false;
        compareTarget = (baseValue * threshold) / 100;
    }

    switch (operator) {
        case '>': return value > compareTarget;
        case '>=': return value >= compareTarget;
        case '<': return value < compareTarget;
        case '<=': return value <= compareTarget;
        case '=': return value == compareTarget;
        default: return false;
    }
};



const checkDuration = async (memberId, config, currentLog) => {
    const since = new Date(Date.now() - config.durationSec * 1000);
    const logs = await MemberBandwidthLog.findAll({
        where: {
            memberId,
            createdAt: {
                [Op.gte]: since
            }
        }
    });

    if (!logs.length) return false;

    return logs.every(l => {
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
                [Op.gte]: since
            }
        }
    });

    if (!logs.length) return false;
    return true;
};

const triggerAlert = async (log, config, value) => {

    // cek apakah sudah ada alert aktif
    const existing = await MemberAlertLog.findOne({
        where: {
            memberId: log.memberId,
            memberAlertConfigId: config.id,
            status: {
                [Op.in]: ['triggered', 'sent']
            }
        }
    });

    if (existing) {
        // sudah ada alert aktif, jangan create lagi
        return;
    }

    const alertLog = await MemberAlertLog.create({
        memberId: log.memberId,
        memberAlertConfigId: config.id,
        memberType: log.memberType,
        metric: config.metric,
        metricValue: value,
        status: 'triggered',
        triggeredAt: new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }))
    });

    // ======================
    // DISPATCH
    // ======================
    if (config.sendWhatsapp) {
        console.log('kirim whatsapp');
    }

    if (config.sendEmail) {
        console.log('kirim email');
    }

    // update jadi sent, TAPI TETAP AKTIF
    await alertLog.update({
        status: 'sent',
        sentAt: new Date()
    });

    console.log(`🚨 ALERT: ${config.name} | ${log.username} | ${config.metric} = ${value}`);
};

