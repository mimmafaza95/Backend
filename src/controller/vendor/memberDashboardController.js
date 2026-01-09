import { Op, fn, col, literal, where } from 'sequelize';
import Member from '../../models/Member.js';
import MemberBandwidthLog from '../../models/MemberBandwidthLog.js';
import MemberAlertLog from '../../models/MemberAlertLog.js';
import VendorPackage from '../../models/VendorPackage.js';
import Users from '../../models/Users.js';
import MemberAlertConfig from '../../models/MemberAlertConfig.js';
import MemberAlertMember from '../../models/MemberAlertMember.js';
import MemberAlertRecipients from '../../models/MemberAlertRecipients.js';
import CompanyInformation from '../../models/CompanyInformation.js';
import Vendor from '../../models/Vendor.js';


export const getMonitoringDashboard = async (req, res) => {
    try {
        const userId = req.userId;
        const { mikrotikId = null, last = 'last_day' } = req.query;

        const getCompany = await CompanyInformation.findOne({
            where: { userId }
        });

        if (!getCompany) {
            return res.json({ success: false, message: 'Company not found' });
        }

        const sinceDate = resolveDateRange(last);

        let vendorFilter = {};
        let memberIncludeForLog = [];

        if (mikrotikId) {
            const vendor = await Vendor.findOne({
                where: { vendorMikrotikId: mikrotikId },
                attributes: ['id', 'vendorMikrotikId']
            });

            if (!vendor) {
                return res.json({
                    success: false,
                    message: 'Vendor not found',
                });
            }

            vendorFilter.vendorId = vendor.id;

            memberIncludeForLog = [
                {
                    model: Member,
                    where: { vendorId: vendor.id },
                    required: true
                }
            ];
        }

        // ===============================
        // 1. TOTAL BANDWIDTH
        // ===============================
        const totalTraffic = await MemberBandwidthLog.findOne({
            attributes: [
                [fn('SUM', col('totalBytes')), 'totalBytes']
            ],
            where: {
                createdAt: { [Op.gte]: sinceDate }
            },
            include: memberIncludeForLog,
            raw: true
        });

        const totalBandwidthBytes = Number(totalTraffic?.totalBytes || 0);

        // ===============================
        // 2. SESSION ACTIVE
        // ===============================
        const memberWhere = {};
        if (vendorFilter.vendorId) {
            memberWhere.vendorId = vendorFilter.vendorId;
        }

        const [totalMember, activeMember] = await Promise.all([
            Member.count({
                where: memberWhere,
                include: {
                    model: Vendor,
                    where: {
                        companyInformationId: getCompany.id
                    }
                }
            }),
            Member.count({
                where: {
                    ...memberWhere,
                    isConnected: true
                },
                include: {
                    model: Vendor,
                    where: {
                        companyInformationId: getCompany.id
                    }
                }
            })
        ]);

        // ===============================
        // 3. AVG BANDWIDTH
        // ===============================
        const avgTraffic = await MemberBandwidthLog.findOne({
            attributes: [
                [fn('AVG', col('totalBytes')), 'avgBytes']
            ],
            where: {
                createdAt: { [Op.gte]: sinceDate }
            },
            include: memberIncludeForLog,
            raw: true
        });

        const avgBandwidthMbps = ((Number(avgTraffic?.avgBytes || 0) * 8) / (1024 * 1024)).toFixed(2);

        // ===============================
        // 4. CRITICAL ALERTS
        // ===============================
        const criticalAlerts = await MemberAlertLog.count({
            include: [
                {
                    model: MemberAlertConfig,
                    where: { severity: 'critical' },
                    required: true
                },
                ...(mikrotikId ? [{
                    model: Member,
                    where: memberWhere,
                    required: true
                }] : [])
            ],
            where: {
                status: { [Op.in]: ['triggered', 'sent'] }
            }
        });

        // ===============================
        // 5. TRAFFIC AGGREGATE
        // ===============================
        const trafficAggregate = await MemberBandwidthLog.findAll({
            attributes: [
                [fn('DATE_FORMAT', col('member_bandwidth_log.createdAt'), '%H:00'), 'hour'],
                [fn('SUM', col('rxBytes')), 'download'],
                [fn('SUM', col('txBytes')), 'upload']
            ],
            where: {
                createdAt: { [Op.gte]: sinceDate }
            },
            include: memberIncludeForLog,
            group: [literal('hour')],
            order: [[literal('hour'), 'DESC']],
            raw: true
        });

        // ===============================
        // 6. PACKAGE DISTRIBUTION
        // ===============================
        const packageDistribution = await VendorPackage.findAll({
            attributes: [
                'id',
                'name',
                [fn('COUNT', col('members.id')), 'total']
            ],
            include: [
                {
                    model: Member,
                    attributes: [],
                    required: false,
                    ...(mikrotikId ? { where: memberWhere } : {})
                }
            ],
            where: {
                companyInformationId: getCompany.id,
                type: 'monthly'
            },
            group: ['vendor_package.id'],
            raw: true
        });

        const totalMemberCount = packageDistribution.reduce(
            (sum, item) => sum + Number(item.total || 0),
            0
        );

        const packageDistributionWithPercent = packageDistribution.map(item => {
            const total = Number(item.total || 0);
            const percentage = totalMemberCount > 0
                ? ((total / totalMemberCount) * 100).toFixed(2)
                : 0;

            return {
                name: item.name || 'Lainnya',
                value: total,           // untuk tooltip / detail
                percentage: Number(percentage) // untuk donut chart
            };
        });

        // ===============================
        // RESPONSE
        // ===============================
        return res.json({
            success: true,
            data: {
                summary: {
                    totalBandwidth: totalBandwidthBytes,
                    sessionActive: {
                        active: activeMember,
                        total: totalMember
                    },
                    avgBandwidthMbps: Number(avgBandwidthMbps),
                    criticalAlerts
                },
                trafficAggregate: trafficAggregate.map(item => ({
                    hour: item.hour,
                    download: Number(item.download || 0),
                    upload: Number(item.upload || 0)
                })),
                packageDistribution: packageDistributionWithPercent
            }
        });

    } catch (error) {
        console.error('getMonitoringDashboard error:', error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};



const resolveDateRange = (last) => {
    const now = new Date();

    switch (last) {
        case 'last_day':
            return new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000);

        case 'last_week':
            return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

        case '14_day':
            return new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

        default:
            return new Date(now.getTime() - 24 * 60 * 60 * 1000); // default 24 jam
    }
};


export const getTopMemberUsage = async (req, res) => {
    try {
        const userId = req.userId;
        const { mikrotikId = null, last = 'last_day' } = req.query;

        // ===============================
        // 1. Ambil company
        // ===============================
        const company = await CompanyInformation.findOne({
            where: { userId }
        });

        if (!company) {
            return res.status(404).json({
                success: false,
                message: 'Company not found'
            });
        }

        // ===============================
        // 2. Resolve vendor (optional)
        // ===============================
        let vendorWhere = {};
        if (mikrotikId) {
            const vendor = await Vendor.findOne({
                where: {
                    vendorMikrotikId: mikrotikId,
                    companyInformationId: company.id
                }
            });

            if (!vendor) {
                return res.status(404).json({
                    success: false,
                    message: 'Vendor not found'
                });
            }

            vendorWhere.vendorId = vendor.id;
        }

        // ===============================
        // 3. Resolve range waktu
        // ===============================
        let startDate = new Date();
        switch (last) {
            case 'last_week':
                startDate.setDate(startDate.getDate() - 7);
                break;
            case '14_day':
                startDate.setDate(startDate.getDate() - 14);
                break;
            case 'last_day':
            default:
                startDate.setDate(startDate.getDate() - 1);
                break;
        }

        // ===============================
        // 4. Query TOP 5
        // ===============================
        const topMembers = await MemberBandwidthLog.findAll({
            attributes: [
                'memberId',
                [fn('SUM', col('member_bandwidth_log.totalBytes')), 'totalUsage'],
                [fn('SUM', col('member_bandwidth_log.rxBytes')), 'download'],
                [fn('SUM', col('member_bandwidth_log.txBytes')), 'upload'],
            ],
            where: {
                createdAt: {
                    [Op.gte]: startDate
                }
            },
            include: [
                {
                    model: Member,
                    attributes: ['id', 'username', 'customerCode','isConnected'],
                    where: vendorWhere,
                    required: true,
                    include: [
                        {
                            model: Users,
                            attributes: ['name', 'email', 'imageProfile'],
                            required: false
                        },
                        {
                            model : VendorPackage,
                            attributes : ['name'],
                            required : false
                        }
                    ]
                }
            ],
            group: ['member.id'],
            order: [[literal('totalUsage'), 'DESC']],
            limit: 5
        });



        // ===============================
        // 5. Format response
        // ===============================
        const result = topMembers.map(item => ({
            memberId: item.memberId,
            username: item['Member.username'],
            name: item['Member.name'],
            totalBytes: Number(item.totalUsage || 0)
        }));

        return res.json({
            success: true,
            data: topMembers
        });

    } catch (error) {
        console.error('getTopMemberUsage error:', error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};