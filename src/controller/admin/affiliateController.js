import Users from "../../models/Users.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import Package from "../../models/Package.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import { Op } from "sequelize";

export const listAffiliates = async (req, res) => {
    try {
        const { page = 1, pageSize = 10, search = "" } = req.query;
        const limit = parseInt(pageSize);
        const offset = (parseInt(page) - 1) * limit;

        // Find users who have referred at least one person OR have a referralCode
        let whereCondition = {
            [Op.or]: [
                { referredBy: { [Op.ne]: null } },
                { referralCode: { [Op.ne]: null } },
            ],
        };

        if (search) {
            whereCondition[Op.and] = [
                {
                    [Op.or]: [
                        { referredBy: { [Op.ne]: null } },
                        { referralCode: { [Op.ne]: null } },
                    ],
                },
                {
                    [Op.or]: [
                        { name: { [Op.like]: `%${search}%` } },
                        { email: { [Op.like]: `%${search}%` } },
                        { referralCode: { [Op.like]: `%${search}%` } },
                        { '$company_information.name$': { [Op.like]: `%${search}%` } },
                    ],
                },
            ];
        }

        // First get distinct users who have been referred by someone (to find affiliate IDs)
        const referredByUsers = await Users.findAll({
            attributes: ["referredBy"],
            where: {
                referredBy: { [Op.ne]: null },
            },
            group: ["referredBy"],
        });

        const affiliateIdsFromReferrals = referredByUsers
            .map((u) => u.referredBy)
            .filter(Boolean);

        // Also get users who have referralCode set
        const usersWithReferralCode = await Users.findAll({
            attributes: ["id"],
            where: {
                referralCode: { [Op.ne]: null },
            },
        });

        const affiliateIdsFromCode = usersWithReferralCode.map((u) => u.id);

        // Combine and deduplicate
        const allAffiliateIds = [...new Set([...affiliateIdsFromReferrals, ...affiliateIdsFromCode])];

        if (allAffiliateIds.length === 0) {
            return res.json({
                success: true,
                data: { rows: [], count: 0 },
                summary: {
                    totalAffiliates: 0,
                    totalCommissionGenerated: 0,
                    totalPayoutProcessed: 0,
                    totalReferralsAll: 0,
                },
            });
        }

        // Get affiliate users with their company info
        let userWhere = { id: { [Op.in]: allAffiliateIds } };
        if (search) {
            userWhere[Op.or] = [
                { name: { [Op.like]: `%${search}%` } },
                { email: { [Op.like]: `%${search}%` } },
                { referralCode: { [Op.like]: `%${search}%` } },
            ];
        }

        const { count, rows: affiliateUsers } = await Users.findAndCountAll({
            where: userWhere,
            attributes: ["id", "name", "email", "referralCode", "createdAt"],
            include: [
                {
                    model: CompanyInformation,
                    attributes: ["name", "whatsappNo"],
                    required: false,
                },
                {
                    model: RekeningVendor,
                    attributes: ["referralBalance", "balance"],
                    required: false,
                },
            ],
            order: [["createdAt", "DESC"]],
            limit,
            offset,
        });

        // Get referral count and total commission for each affiliate
        const affiliateData = await Promise.all(
            affiliateUsers.map(async (user) => {
                const referredUsers = await Users.findAll({
                    where: { referredBy: user.id },
                    attributes: ["id"],
                });

                const referredUserIds = referredUsers.map((u) => u.id);
                const totalReferrals = referredUserIds.length;

                let totalCommission = 0;
                if (referredUserIds.length > 0) {
                    const allPayments = await BussinessHistoryPayment.findAll({
                        where: {
                            userId: { [Op.in]: referredUserIds },
                            status: "SUCCESS",
                        },
                        attributes: ["amount"],
                    });
                    totalCommission = allPayments.reduce(
                        (sum, p) => sum + Math.floor((p.amount || 0) * 0.1),
                        0
                    );
                }

                const rekening = user.rekening_vendor;
                const balance = rekening?.referralBalance || 0;

                return {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    referralCode: user.referralCode || "-",
                    companyName: user.company_information?.name || "-",
                    whatsappNo: user.company_information?.whatsappNo || "-",
                    totalReferrals,
                    balance,
                    totalCommission,
                    joinedAt: new Date(user.createdAt).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                    }),
                };
            })
        );

        // Calculate summary
        const allAffiliateUsers = await Users.findAll({
            where: { id: { [Op.in]: allAffiliateIds } },
            attributes: ["id"],
            include: [
                {
                    model: RekeningVendor,
                    attributes: ["referralBalance"],
                    required: false,
                },
            ],
        });

        let totalCommissionGenerated = 0;
        let totalReferralsAll = 0;
        for (const user of allAffiliateUsers) {
            const referredIds = await Users.findAll({
                where: { referredBy: user.id },
                attributes: ["id"],
            });
            const ids = referredIds.map((u) => u.id);
            totalReferralsAll += ids.length;

            if (ids.length > 0) {
                const payments = await BussinessHistoryPayment.findAll({
                    where: { userId: { [Op.in]: ids }, status: "SUCCESS" },
                    attributes: ["amount"],
                });
                totalCommissionGenerated += payments.reduce(
                    (sum, p) => sum + Math.floor((p.amount || 0) * 0.1),
                    0
                );
            }
        }

        const totalPayoutProcessed =
            (await HistoryPayment.sum("amount", {
                where: {
                    paymentType: "withdraw_affiliate",
                    status: "SUCCESS",
                },
            })) || 0;

        return res.json({
            success: true,
            data: {
                count,
                rows: affiliateData,
            },
            summary: {
                totalAffiliates: allAffiliateIds.length,
                totalCommissionGenerated,
                totalPayoutProcessed,
                totalReferralsAll,
            },
        });
    } catch (error) {
        console.error("Admin List Affiliates Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Terjadi kesalahan server",
        });
    }
};

export const getAffiliateDetail = async (req, res) => {
    try {
        const { id } = req.params;

        const user = await Users.findByPk(id, {
            attributes: ["id", "name", "email", "referralCode", "createdAt"],
            include: [
                {
                    model: CompanyInformation,
                    attributes: ["name", "whatsappNo"],
                    required: false,
                },
                {
                    model: RekeningVendor,
                    attributes: ["referralBalance", "bank", "accountNumber", "name"],
                    required: false,
                },
            ],
        });

        if (!user) {
            return res.json({
                success: false,
                message: "User tidak ditemukan",
            });
        }

        // Count referrals
        const referredUsers = await Users.findAll({
            where: { referredBy: id },
            attributes: ["id"],
        });
        const referredUserIds = referredUsers.map((u) => u.id);
        const totalReferrals = referredUserIds.length;

        // Commission this month
        let commissionThisMonth = 0;
        if (referredUserIds.length > 0) {
            const now = new Date();
            const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
            const endOfMonth = new Date(
                now.getFullYear(),
                now.getMonth() + 1,
                0,
                23,
                59,
                59
            );

            const monthlyPayments = await BussinessHistoryPayment.findAll({
                where: {
                    userId: { [Op.in]: referredUserIds },
                    status: "SUCCESS",
                    createdAt: { [Op.between]: [startOfMonth, endOfMonth] },
                },
                attributes: ["amount"],
            });
            commissionThisMonth = Math.floor(
                monthlyPayments.reduce((sum, p) => sum + (p.amount || 0), 0) * 0.1
            );
        }

        // Total payout
        const totalPayout =
            (await HistoryPayment.sum("amount", {
                where: {
                    userId: id,
                    paymentType: "withdraw_affiliate",
                    status: "SUCCESS",
                },
            })) || 0;

        const rekening = user.rekening_vendor;

        return res.json({
            success: true,
            data: {
                id: user.id,
                name: user.name,
                email: user.email,
                referralCode: user.referralCode || "-",
                companyName: user.company_information?.name || "-",
                whatsappNo: user.company_information?.whatsappNo || "-",
                joinedAt: new Date(user.createdAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                }),
                balance: rekening?.referralBalance || 0,
                bankName: rekening?.bank || "",
                bankAccountNumber: rekening?.accountNumber || "",
                bankAccountName: rekening?.name || "",
                commissionThisMonth,
                totalReferrals,
                totalPayout,
            },
        });
    } catch (error) {
        console.error("Admin Affiliate Detail Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Terjadi kesalahan server",
        });
    }
};

export const getAffiliateReferrals = async (req, res) => {
    try {
        const { id } = req.params;
        const { page = 1, pageSize = 10, search = "" } = req.query;
        const limit = parseInt(pageSize);
        const offset = (parseInt(page) - 1) * limit;

        let whereCondition = { referredBy: id };
        if (search) {
            whereCondition[Op.or] = [
                { name: { [Op.like]: `%${search}%` } },
                { email: { [Op.like]: `%${search}%` } },
                { "$company_information.name$": { [Op.like]: `%${search}%` } },
            ];
        }

        const { count, rows: referredUsers } = await Users.findAndCountAll({
            where: whereCondition,
            attributes: ["id", "name", "email", "createdAt"],
            include: [
                {
                    model: CompanyInformation,
                    attributes: ["name", "whatsappNo"],
                    required: false,
                },
                {
                    model: VendorSubscription,
                    attributes: ["status", "packageId", "price", "startDate", "endDate"],
                    required: false,
                    include: [
                        {
                            model: Package,
                            attributes: ["name", "slug", "price"],
                            required: false,
                        },
                    ],
                },
            ],
            order: [["createdAt", "DESC"]],
            limit,
            offset,
            subQuery: false,
        });

        const referredUserIds = referredUsers.map((u) => u.id);
        let referralCommissionMap = {};
        if (referredUserIds.length > 0) {
            const allPayments = await BussinessHistoryPayment.findAll({
                where: {
                    userId: { [Op.in]: referredUserIds },
                    status: "SUCCESS",
                },
                attributes: ["userId", "amount"],
            });

            for (const payment of allPayments) {
                if (!referralCommissionMap[payment.userId]) {
                    referralCommissionMap[payment.userId] = {
                        totalEarned: 0,
                        count: 0,
                        totalPaid: 0,
                    };
                }
                referralCommissionMap[payment.userId].totalEarned += Math.floor(
                    (payment.amount || 0) * 0.1
                );
                referralCommissionMap[payment.userId].count += 1;
                referralCommissionMap[payment.userId].totalPaid += payment.amount || 0;
            }
        }

        const referrals = referredUsers.map((user) => {
            const company = user.company_information;
            const subscription = user.vendor_subcription;
            const pkg = subscription?.package;
            const paymentInfo =
                referralCommissionMap[user.id] || {
                    totalEarned: 0,
                    count: 0,
                    totalPaid: 0,
                };

            const pkgPrice = subscription?.price || pkg?.price || 0;
            const estMonthlyCommission =
                subscription?.status === "active" ? Math.floor(pkgPrice * 0.1) : 0;

            return {
                id: user.id,
                email: user.email,
                companyName: company?.name || user.name,
                whatsappNo: company?.whatsappNo || "-",
                joinedAt: new Date(user.createdAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                }),
                packageName: pkg?.name || "-",
                packagePrice: pkgPrice,
                startDate: subscription?.startDate
                    ? new Date(subscription.startDate).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                      })
                    : "-",
                endDate: subscription?.endDate
                    ? new Date(subscription.endDate).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                      })
                    : "-",
                status: subscription?.status === "active" ? "Aktif" : "Tidak Aktif",
                totalEarned: paymentInfo.totalEarned,
                totalPaymentsCount: paymentInfo.count,
                totalPaymentsAmount: paymentInfo.totalPaid,
                estimatedEarnings: estMonthlyCommission,
            };
        });

        return res.json({
            success: true,
            data: { count, rows: referrals },
        });
    } catch (error) {
        console.error("Admin Affiliate Referrals Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Terjadi kesalahan server",
        });
    }
};

export const getAffiliatePayouts = async (req, res) => {
    try {
        const { id } = req.params;
        const { page = 1, pageSize = 10, search = "" } = req.query;
        const limit = parseInt(pageSize);
        const offset = (parseInt(page) - 1) * limit;

        let whereCondition = {
            userId: id,
            paymentType: "withdraw_affiliate",
        };

        if (search) {
            whereCondition[Op.or] = [
                { invoiceId: { [Op.like]: `%${search}%` } },
                { description: { [Op.like]: `%${search}%` } },
                { status: { [Op.like]: `%${search}%` } },
            ];
        }

        const { count, rows: history } = await HistoryPayment.findAndCountAll({
            where: whereCondition,
            order: [["createdAt", "DESC"]],
            limit,
            offset,
        });

        const data = history.map((item) => {
            const parts = item.description
                ? item.description.split(" | ")
                : ["-", "-", "-"];
            return {
                id: item.id,
                invoiceId: item.invoiceId,
                amount: item.amount,
                adminFee: item.adminFee || 0,
                totalAmount:
                    item.totalAmount || item.amount - (item.adminFee || 0),
                createdAt: new Date(item.createdAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                }),
                bankName: parts[0] || "-",
                bankAccountNumber: parts[1] || "-",
                bankAccountName: parts[2] || "-",
                status: item.status,
            };
        });

        return res.json({
            success: true,
            data: { count, rows: data },
        });
    } catch (error) {
        console.error("Admin Affiliate Payouts Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Terjadi kesalahan server",
        });
    }
};
