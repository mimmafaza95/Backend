import MemberAlertConfig from '../models/MemberAlertConfig.js';
import MemberAlertMember from '../models/MemberAlertMember.js';
import MemberAlertLog from '../models/MemberAlertLog.js';
import MemberBandwidthLog from '../models/MemberBandwidthLog.js';
import { Op } from 'sequelize';
import Vendor from '../models/Vendor.js';
import MemberAlertRecipients from '../models/MemberAlertRecipients.js';
import UserPermissions from '../models/UserPermissions.js';
import WhatsappModule from '../models/WhatsappModule.js';
import { transporter } from '../config/Mailer.js';
import VendorSmtp from '../models/VendorSmtp.js';
import { createJobsWhatsappBroadcast } from './job/jobWhatsappBot.js';
import dotenv from 'dotenv';
import CompanyInformation from '../models/CompanyInformation.js';
import Member from '../models/Member.js';
import Users from '../models/Users.js';
import MemberMonitoringConfig from '../models/MemberMonitoringConfig.js';
dotenv.config()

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

    const getConfigGlobal = await MemberMonitoringConfig.findOne({
        where: {
            companyInformationId: config.companyInformationId
        }
    })

    const getCompany = await CompanyInformation.findByPk(config.companyInformationId, {
        attributes: ['id', 'vendorCode', 'name']
    });

    const getMember = await Member.findByPk(log.memberId, {
        attributes: ['id', 'username', 'memberType'],
        include: {
            model: Users,
            attributes: ['name', 'email'],
        }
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
        status: 'triggered',
        triggeredAt: new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }))
    });

    // ======================
    // DISPATCH
    // ======================
    const getUserConfig = await MemberAlertRecipients.findAll({
        where: {
            memberAlertConfigId: config.id
        }
    });
    console.log(getUserConfig, 'ini ada penerima')
    const listUserId = getUserConfig.map(item => item.userId)
    const getListUser = await Users.findAll({
        where: {
            id: {
                [Op.in]: listUserId
            }
        },
        attributes: ['email'],
        include: {
            model: UserPermissions,
            attributes: ['whatsappNo']
        }
    })

    const listEmail = getListUser.map(item => item.email).filter(Boolean)
    const listWa = getListUser.map(item => item.user_permission.whatsappNo).filter(Boolean)
    console.log(listWa, listEmail, 'ini data list nya')
    let dataMessage = buildMonitoringMessage({ company: getCompany, log, member: getMember })
    let dataMesageMail = buildMonitoringEmailHtml({ company: getCompany, log, member: getMember })

    console.log(dataMessage, 'ini dataMessage')
    console.log(dataMesageMail, 'ini dataMesageMail')

    console.log(config, 'ini config')

    if (config.sendWhatsapp && getConfigGlobal.whatsappModuleId) {
        console.log('masuk kirim whatsapp')
        sendWhatsappUser(getConfigGlobal.whatsappModuleId, listWa, dataMessage, getCompany, log)
    }

    if (config.sendEmail && getConfigGlobal.vendorSmtpId) {
        console.log('masuk kirim email')
        sendEmailUser(config, getConfigGlobal.vendorSmtpId, listEmail, dataMesageMail, getCompany)
    }

    // update jadi sent, TAPI TETAP AKTIF
    await alertLog.update({
        status: 'sent',
        sentAt: new Date()
    });

    console.log(`🚨 ALERT: ${config.name} | ${log.username} | ${config.metric} = ${value}`);
};


const buildMonitoringMessage = ({ company, log, member }) => {

    const onlineStatus = log.isOnline ? '🟢 ONLINE' : '🔴 OFFLINE';

    return `
🚨 *MONITORING ALERT* 🚨

Perusahaan     : ${company.name}
Router         : ${log.routerIdentity || '-'}

Nama Pelanggan : ${member?.user.name || '-'}
Status         : ${onlineStatus}
Service        : ${log.memberType}
Username       : ${log.username || '-'}
IP Address     : ${log.ipAddress || '-'}
MAC Address    : ${log.macAddress || '-'}

Uptime         : ${formatDuration(log.uptimeSec)}

RX Usage       : ${formatBytes(log.rxBytes)}
TX Usage       : ${formatBytes(log.txBytes)}
Total Usage    : ${formatBytes(log.totalBytes)}

Source         : ${log.source}
Waktu          : ${new Intl.DateTimeFormat('id-ID', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric'
    }).format(new Date())}

Mohon segera dilakukan pengecekan.
`;
};

const buildMonitoringEmailHtml = ({ company, log, member }) => {

    const onlineStatus = log.isOnline ? 'ONLINE' : 'OFFLINE';
    const statusColor = log.isOnline ? '#28a745' : '#dc3545';

    return `
<div style="font-family: Arial, sans-serif; line-height:1.6; color:#333;">
    <h2 style="color:${statusColor};">🚨 Monitoring Alert - ${onlineStatus}</h2>

    <table cellpadding="6" cellspacing="0" width="100%" style="border-collapse:collapse;">
        <tr><td><strong>Perusahaan</strong></td><td>: ${company.name}</td></tr>
        <tr><td><strong>Router</strong></td><td>: ${log.routerIdentity || '-'}</td></tr>
        <tr><td><strong>Service</strong></td><td>: ${log.memberType}</td></tr>
        <tr><td><strong>Nama Pelanggan</strong></td><td>: ${member?.user.name || '-'}</td></tr>
        <tr><td><strong>Username</strong></td><td>: ${log.username || '-'}</td></tr>
        <tr><td><strong>IP Address</strong></td><td>: ${log.ipAddress || '-'}</td></tr>
        <tr><td><strong>MAC Address</strong></td><td>: ${log.macAddress || '-'}</td></tr>
        <tr><td><strong>Status</strong></td><td>: <span style="color:${statusColor};">${onlineStatus}</span></td></tr>
        <tr><td><strong>Uptime</strong></td><td>: ${formatDuration(log.uptimeSec)}</td></tr>
        <tr><td><strong>RX Usage</strong></td><td>: ${formatBytes(log.rxBytes)}</td></tr>
        <tr><td><strong>TX Usage</strong></td><td>: ${formatBytes(log.txBytes)}</td></tr>
        <tr><td><strong>Total Usage</strong></td><td>: ${formatBytes(log.totalBytes)}</td></tr>
        <tr><td><strong>Waktu</strong></td><td>: ${new Intl.DateTimeFormat('id-ID', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric'
    }).format(new Date())}</td></tr>
    </table>

    <p style="margin-top:15px;">
        Mohon segera dilakukan pengecekan pada member terkait.
    </p>

    <p style="font-size:12px;color:#888;">
        Email ini dikirim otomatis oleh sistem monitoring.
    </p>
</div>
`;
};


const sendEmailUser = async (config, vendorSmtpId, listEmail = [], dataMessageMail, company) => {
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
            fromEmail: smtpData?.email || process.env.SMTP_FROM_EMAIL
        };

        // Validasi minimal
        if (!dataMail.host || !dataMail.port || !dataMail.user || !dataMail.pass) {
            throw new Error('Konfigurasi SMTP tidak lengkap (baik dari DB maupun ENV)');
        }

        const transport = transporter(
            dataMail.host,
            dataMail.user,
            dataMail.pass,
            dataMail.port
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
                        company
                    },
                    template: 'reminder_member',
                });

                results.push({
                    email,
                    status: 'success',
                    messageId: info.messageId
                });

            } catch (err) {
                console.error(`❌ Gagal kirim email ke ${email}:`, err.message);

                results.push({
                    email,
                    status: 'failed',
                    error: err.message
                });
            }
        }

        console.log({
            success: true,
            total: listEmail.length,
            results
        }, 'ini gaes')

        return {
            success: true,
            total: listEmail.length,
            results
        };

    } catch (error) {
        console.error('🔥 Error di sendEmailUser:', error.message);

        return {
            success: false,
            error: error.message
        };
    }
};



const sendWhatsappUser = async (whatsappModuleId, listWa, dataMessage, company) => {
    const getModule = await WhatsappModule.findByPk(whatsappModuleId)
    let target = listWa.map(item => {
        return {
            number: item,
            message: dataMessage
        }
    })

    for (let i = 0; i < target.length; i++) {
        const element = target[i];
        createJobsWhatsappBroadcast({
            companyId: company.vendorCode,
            token: getModule.token,
            body: [element]
        })
    }
}

const formatBytes = (bytes, decimals = 2) => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
};

const formatBps = (bps) => {
    if (!bps || bps === 0) return '0 bps';
    return formatBytes(bps) + '/s';
};

const formatDuration = (seconds) => {
    if (!seconds || seconds === 0) return '0 detik';

    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;

    let result = [];
    if (h > 0) result.push(`${h} jam`);
    if (m > 0) result.push(`${m} menit`);
    if (s > 0) result.push(`${s} detik`);

    return result.join(' ');
};



