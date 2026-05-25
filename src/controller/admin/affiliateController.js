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

        // Source 1: Users who have referred at least one person (any role)
        const referredByUsers = await Users.findAll({
            attributes: ["referredBy"],
            where: { referredBy: { [Op.ne]: null } },
            group: ["referredBy"],
        });
        const idsFromReferrals = referredByUsers
            .map((u) => u.referredBy)
            .filter(Boolean);

        // Source 2: Users whose role is 'affiliate' (even with 0 referrals)
        const affiliateRoleUsers = await Users.findAll({
            attributes: ["id"],
            where: { role: "affiliate" },
        });
        const idsFromRole = affiliateRoleUsers.map((u) => u.id);

        // Combine and deduplicate
        let affiliateIds = [...new Set([...idsFromReferrals, ...idsFromRole])];

        if (affiliateIds.length === 0) {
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

        // Load all matching users
        let userWhere = { id: { [Op.in]: affiliateIds } };
        if (search) {
            userWhere[Op.or] = [
                { name: { [Op.like]: `%${search}%` } },
                { email: { [Op.like]: `%${search}%` } },
                { "$company_information.name$": { [Op.like]: `%${search}%` } },
            ];
        }

        const allAffiliateUsers = await Users.findAll({
            where: userWhere,
            attributes: ["id", "name", "email", "referralCode", "role", "createdAt"],
            include: [
                {
                    model: CompanyInformation,
                    attributes: ["name", "whatsappNo", "vendorCode"],
                    required: false,
                },
                {
                    model: RekeningVendor,
                    attributes: ["referralBalance", "balance"],
                    required: false,
                },
            ],
            order: [["createdAt", "DESC"]],
        });

        // Verify which IDs actually exist (for summary count)
        const existingIds = allAffiliateUsers.map((u) => u.id);

        // Batch: all referred users
        const allReferred = await Users.findAll({
            attributes: ["referredBy", "id"],
            where: { referredBy: { [Op.in]: existingIds } },
        });

        const referralCountMap = {};
        for (const r of allReferred) {
            if (!referralCountMap[r.referredBy]) referralCountMap[r.referredBy] = [];
            referralCountMap[r.referredBy].push(r.id);
        }

        // Batch: all payments
        const allReferredIds = allReferred.map((r) => r.id);
        let allPayments = [];
        if (allReferredIds.length > 0) {
            allPayments = await BussinessHistoryPayment.findAll({
                where: { userId: { [Op.in]: allReferredIds }, status: "SUCCESS" },
                attributes: ["userId", "amount"],
            });
        }

        const commissionMap = {};
        for (const p of allPayments) {
            if (!commissionMap[p.userId]) commissionMap[p.userId] = 0;
            commissionMap[p.userId] += Math.floor((p.amount || 0) * 0.1);
        }

        // Build affiliate data
        const affiliateData = allAffiliateUsers.map((user) => {
            const referredIds = referralCountMap[user.id] || [];
            const totalReferrals = referredIds.length;

            let totalCommission = 0;
            for (const rid of referredIds) {
                totalCommission += commissionMap[rid] || 0;
            }

            const rekening = user.rekening_vendor;
            const balance = rekening?.referralBalance || 0;
            const vendorCode = user.company_information?.vendorCode;

            return {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role || "-",
                referralCode: vendorCode || user.referralCode || "-",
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
        });

        // Sort: users with referrals come first
        affiliateData.sort((a, b) => b.totalReferrals - a.totalReferrals);

        // Pagination
        const totalFiltered = affiliateData.length;
        const pagedData = affiliateData.slice(offset, offset + limit);

        // Calculate summary
        let totalReferralsAll = 0;
        let totalCommissionGenerated = 0;
        for (const id of existingIds) {
            const ids = referralCountMap[id] || [];
            totalReferralsAll += ids.length;
            for (const rid of ids) {
                totalCommissionGenerated += commissionMap[rid] || 0;
            }
        }

        const totalPayoutProcessed =
            (await HistoryPayment.sum("amount", {
                where: { paymentType: "withdraw_affiliate", status: "SUCCESS" },
            })) || 0;

        return res.json({
            success: true,
            data: { count: totalFiltered, rows: pagedData },
            summary: {
                totalAffiliates: existingIds.length,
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
        const vendorCode = user.company_information?.vendorCode;

        return res.json({
            success: true,
            data: {
                id: user.id,
                name: user.name,
                email: user.email,
                referralCode: vendorCode || user.referralCode || "-",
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
