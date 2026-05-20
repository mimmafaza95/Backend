import Users from "../../models/Users.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import Package from "../../models/Package.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import { Op, fn, col, literal } from "sequelize";
import { sendNotification } from "../../helper/HelperAll.js";
import { sendNotifUser } from "../../helper/WebPush.js";

/**
 * GET /affiliate/dashboard
 * Returns all dashboard data for the authenticated affiliate user:
 *  - balance (saldo tersedia)
 *  - commissionThisMonth
 *  - totalReferrals (count)
 *  - totalPayout (placeholder for future)
 *  - recentReferrals (list of referred companies with their payment/subscription info)
 */
export const getDashboard = async (req, res) => {
    try {
        const affiliateUserId = req.userId;

        // 1. Get affiliate's balance from rekening_vendor
        const rekening = await RekeningVendor.findOne({
            where: { userId: affiliateUserId },
            attributes: ["referralBalance", "bank", "accountNumber", "name"],
        });
        const balance = rekening?.referralBalance || 0;

        // 2. Get all referred users (users who registered with referredBy = this affiliate)
        const referredUsers = await Users.findAll({
            where: { referredBy: affiliateUserId },
            attributes: ["id", "name", "email", "createdAt"],
            include: [
                {
                    model: CompanyInformation,
                    attributes: ["name", "whatsappNo", "vendorCode"],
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
        });

        const totalReferrals = referredUsers.length;

        // 3. Collect all referred user IDs for payment queries
        const referredUserIds = referredUsers.map((u) => u.id);

        // 4. Calculate commission this month from bussiness_history_payment
        //    Commission = 10% of each PAID payment by referred users
        let commissionThisMonth = 0;
        if (referredUserIds.length > 0) {
            const now = new Date();
            const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
            const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

            const monthlyPayments = await BussinessHistoryPayment.findAll({
                where: {
                    userId: { [Op.in]: referredUserIds },
                    status: "SUCCESS",
                    createdAt: {
                        [Op.between]: [startOfMonth, endOfMonth],
                    },
                },
                attributes: ["amount"],
            });

            const totalPaidThisMonth = monthlyPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
            commissionThisMonth = Math.floor(totalPaidThisMonth * 0.10);
        }

        // 5. Calculate total commission earned (all time) for each referred user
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
                    referralCommissionMap[payment.userId] = 0;
                }
                referralCommissionMap[payment.userId] += Math.floor((payment.amount || 0) * 0.10);
            }
        }

        // 6. Build the recent referrals list (max 5 for dashboard)
        const recentReferrals = referredUsers.slice(0, 5).map((user) => {
            const company = user.company_information;
            const subscription = user.vendor_subcription;
            const pkg = subscription?.package;

            return {
                id: user.id,
                companyName: company?.name || user.name,
                whatsappNo: company?.whatsappNo || "-",
                joinedAt: new Date(user.createdAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                }),
                packageName: pkg?.name || "-",
                status: subscription?.status === "active" ? "Aktif" : "Tidak Aktif",
                commission: referralCommissionMap[user.id] || 0,
            };
        });

        const completedPayouts = await HistoryPayment.sum("amount", {
            where: {
                userId: affiliateUserId,
                paymentType: "withdraw_affiliate",
                status: "SUCCESS",
            },
        });
        const totalPayout = completedPayouts || 0;

        const recentPayoutsHistory = await HistoryPayment.findAll({
            where: {
                userId: affiliateUserId,
                paymentType: "withdraw_affiliate",
            },
            order: [["createdAt", "DESC"]],
            limit: 5,
        });

        const recentPayouts = recentPayoutsHistory.map((item) => {
            const parts = item.description ? item.description.split(" | ") : ["-", "-", "-"];
            return {
                id: item.id,
                invoiceId: item.invoiceId,
                amount: item.amount,
                adminFee: item.adminFee || 0,
                totalAmount: item.totalAmount || (item.amount - (item.adminFee || 0)),
                createdAt: new Date(item.createdAt).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                }),
                bankName: parts[0] || "-",
                bankAccountNumber: parts[1] || "-",
                bankAccountName: parts[2] || "-",
                status: item.status,
            };
        });

        return res.json({
            success: true,
            data: {
                balance,
                bankName: rekening?.bank || "",
                bankAccountNumber: rekening?.accountNumber || "",
                bankAccountName: rekening?.name || "",
                commissionThisMonth,
                totalReferrals,
                totalPayout,
                recentReferrals,
                recentPayouts,
            },
        });
    } catch (error) {
        console.error("Affiliate Dashboard Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Terjadi kesalahan server",
        });
    }
};

/**
 * GET /affiliate/referrals
 * Returns the full list of referred users with detailed info
 */
export const getReferrals = async (req, res) => {
    try {
        const affiliateUserId = req.userId;
        const { page = 1, pageSize = 10, search = "" } = req.query;
        const limit = parseInt(pageSize);
        const offset = (parseInt(page) - 1) * limit;

        let whereCondition = { referredBy: affiliateUserId };
        if (search) {
            whereCondition[Op.or] = [
                { name: { [Op.like]: `%${search}%` } },
                { email: { [Op.like]: `%${search}%` } },
                { '$company_information.name$': { [Op.like]: `%${search}%` } }
            ];
        }

        const { count, rows: referredUsers } = await Users.findAndCountAll({
            where: whereCondition,
            attributes: ["id", "name", "email", "createdAt"],
            include: [
                {
                    model: CompanyInformation,
                    attributes: ["name", "whatsappNo", "vendorCode"],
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

        // Get all payments for commission calculation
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
                referralCommissionMap[payment.userId].totalEarned += Math.floor((payment.amount || 0) * 0.10);
                referralCommissionMap[payment.userId].count += 1;
                referralCommissionMap[payment.userId].totalPaid += (payment.amount || 0);
            }
        }

        const referrals = referredUsers.map((user) => {
            const company = user.company_information;
            const subscription = user.vendor_subcription;
            const pkg = subscription?.package;
            const paymentInfo = referralCommissionMap[user.id] || { totalEarned: 0, count: 0, totalPaid: 0 };
            
            const pkgPrice = subscription?.price || pkg?.price || 0;
            const estMonthlyCommission = subscription?.status === "active" ? Math.floor(pkgPrice * 0.10) : 0;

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
                startDate: subscription?.startDate ? new Date(subscription.startDate).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                }) : "-",
                endDate: subscription?.endDate ? new Date(subscription.endDate).toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                }) : "-",
                status: subscription?.status === "active" ? "Aktif" : "Tidak Aktif",
                totalEarned: paymentInfo.totalEarned,
                totalPaymentsCount: paymentInfo.count,
                totalPaymentsAmount: paymentInfo.totalPaid,
                estimatedEarnings: estMonthlyCommission,
            };
        });

        return res.json({
            success: true,
            data: {
                count,
                rows: referrals
            },
        });
    } catch (error) {
        console.error("Affiliate Referrals Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Terjadi kesalahan server",
        });
    }
};

/**
 * POST /affiliate/withdraw
 * Create a new withdrawal request for affiliate commission
 */
export const requestWithdraw = async (req, res) => {
    try {
        const affiliateUserId = req.userId;
        const { amount, bankName, bankAccountNumber, bankAccountName } = req.body;

        if (!amount || amount <= 0) {
            return res.json({
                success: false,
                message: "Nominal penarikan tidak valid",
            });
        }

        if (!bankName || !bankAccountNumber || !bankAccountName) {
            return res.json({
                success: false,
                message: "Semua kolom rekening wajib diisi",
            });
        }

        const getUser = await Users.findByPk(affiliateUserId);
        if (!getUser) {
            return res.json({
                success: false,
                message: "User tidak ditemukan",
            });
        }

        const CekRekening = await RekeningVendor.findOne({
            where: { userId: affiliateUserId },
        });

        if (!CekRekening || CekRekening.referralBalance < amount) {
            return res.json({
                success: false,
                message: "Saldo Anda tidak mencukupi",
            });
        }

        // Deduct from referralBalance and save bank details
        await CekRekening.update({
            referralBalance: CekRekening.referralBalance - amount,
            bank: bankName,
            accountNumber: bankAccountNumber,
            name: bankAccountName,
        });

        const invoiceId = `WD-AFF-${Math.floor(10000000 + Math.random() * 9000000000)}`;

        const adminFee = 2000;
        const netAmount = amount - adminFee;

        const createHistory = await HistoryPayment.create({
            invoiceId: invoiceId,
            title: "Penarikan Komisi Afiliasi",
            name: getUser.name,
            status: "PENDING",
            paymentType: "withdraw_affiliate",
            paymentMethod: "Transfer",
            amount: amount,
            totalAmount: netAmount,
            adminFee: adminFee,
            userId: affiliateUserId,
            description: `${bankName} | ${bankAccountNumber} | ${bankAccountName}`,
        });

        // Notify all Admin users
        const admins = await Users.findAll({
            where: { role: "admin" },
        });

        for (const admin of admins) {
            await sendNotification({
                title: "Pengajuan Penarikan Komisi Afiliasi Baru",
                description: `${getUser.name} mengajukan penarikan komisi sebesar Rp ${amount.toLocaleString()}`,
                slug: "withdraw_affiliate_request",
                payload: JSON.stringify({
                    invoiceId: createHistory.invoiceId,
                    amount: createHistory.amount,
                    userId: getUser.id,
                }),
                route: "/wiku-master-controle/request_withdraw",
                userId: admin.id,
            });
        }

        const adminIds = admins.map((a) => a.id);
        if (adminIds.length > 0) {
            const message = {
                icon: "info",
                title: "Pengajuan Penarikan Komisi Afiliasi Baru",
                message: `${getUser.name} mengajukan penarikan komisi sebesar Rp ${amount.toLocaleString()}.`,
                type: "notif",
                isStore: true,
                store: ["admin/getHistoryPayment"],
            };
            sendNotifUser(adminIds, message);
        }

        return res.json({
            success: true,
            message: "Permintaan penarikan komisi berhasil dikirim",
            data: createHistory,
        });
    } catch (error) {
        console.error("Affiliate Withdraw Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Terjadi kesalahan server",
        });
    }
};

/**
 * GET /affiliate/withdraw_history
 * Fetch withdrawal history for the logged in affiliate
 */
export const getWithdrawHistory = async (req, res) => {
    try {
        const affiliateUserId = req.userId;
        const { page = 1, pageSize = 10, search = "" } = req.query;
        const limit = parseInt(pageSize);
        const offset = (parseInt(page) - 1) * limit;

        let whereCondition = {
            userId: affiliateUserId,
            paymentType: "withdraw_affiliate",
        };

        if (search) {
            whereCondition[Op.or] = [
                { invoiceId: { [Op.like]: `%${search}%` } },
                { description: { [Op.like]: `%${search}%` } },
                { status: { [Op.like]: `%${search}%` } }
            ];
        }

        const { count, rows: history } = await HistoryPayment.findAndCountAll({
            where: whereCondition,
            order: [["createdAt", "DESC"]],
            limit,
            offset,
        });

        const data = history.map((item) => {
            const parts = item.description ? item.description.split(" | ") : ["-", "-", "-"];
            return {
                id: item.id,
                invoiceId: item.invoiceId,
                amount: item.amount,
                adminFee: item.adminFee || 0,
                totalAmount: item.totalAmount || (item.amount - (item.adminFee || 0)),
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
            data: {
                count,
                rows: data
            },
        });
    } catch (error) {
        console.error("Affiliate Withdraw History Error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Terjadi kesalahan server",
        });
    }
};
