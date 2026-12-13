import WhatsappHistory from "../../models/WhatsappHistory.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Users from "../../models/Users.js";
import Member from "../../models/Member.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import WhatsappBalanceHistory from "../../models/WhatsappBalanceHistory.js";
import { setPaymentTripayBusiness } from "../../helper/paymentGetway.js";
import { Sequelize, Op } from "sequelize";
import axios from "axios";
import WhatsappClient from "../../helper/WhatsapClient.js";
import Vendor from "../../models/Vendor.js";
import { resolveWaToken, downloadAndStoreWaMedia } from "../../helper/WaMediaHelper.js";

export const getConversations = async (req, res) => {
    try {
        const { deviceId } = req.query;

        const device = await WhatsappModule.findByPk(deviceId, { attributes: ["id", "userId", "deviceType", "number"] });

        // Helper: check if this is admin official device (shared number)
        const isAdminOfficial = device?.deviceType === 'waba_official' && device?.userId === null;

        let conversations;

        if (isAdminOfficial) {
            // Admin official: query ALL messages involving the admin's phone number
            // across ALL devices (official + waba_official), not just matching by `number` field
            const adminNumber = device.number; // e.g. '085177833891'
            const normalized = adminNumber.startsWith('0')
                ? '62' + adminNumber.slice(1)
                : adminNumber;
            const plusNumber = '+' + normalized;
            const altNumber = normalized.startsWith('62') ? '0' + normalized.slice(2) : normalized;

            const adminPhoneVariants = [adminNumber, normalized, plusNumber, altNumber];

            // Find ALL whatsapp_module IDs (official + waba_official)
            const allDevices = await WhatsappModule.findAll({
                where: { deviceType: { [Op.in]: ['waba_official', 'waba_official'] } },
                attributes: ["id"],
            });
            const allDeviceIds = allDevices.map(d => d.id);

            conversations = await WhatsappHistory.findAll({
                where: {
                    whatsapp_module_id: { [Op.in]: allDeviceIds },
                    [Op.or]: [
                        { from: { [Op.in]: adminPhoneVariants } },
                        { to: { [Op.in]: adminPhoneVariants } }
                    ]
                },
                attributes: [
                    [Sequelize.fn('MAX', Sequelize.col('createdAt')), 'lastMessageAt'],
                    [Sequelize.literal(`CASE 
                        WHEN isIncoming = 1 THEN 
                            CASE 
                                WHEN \`from\` LIKE '+%' THEN SUBSTRING(\`from\`, 2)
                                WHEN \`from\` LIKE '0%' THEN CONCAT('62', SUBSTRING(\`from\`, 2)) 
                                ELSE \`from\` 
                            END
                        ELSE 
                            CASE 
                                WHEN \`to\` LIKE '+%' THEN SUBSTRING(\`to\`, 2)
                                WHEN \`to\` LIKE '0%' THEN CONCAT('62', SUBSTRING(\`to\`, 2)) 
                                ELSE \`to\` 
                            END
                    END`), 'contactNumber']
                ],
                group: [Sequelize.literal(`CASE 
                        WHEN isIncoming = 1 THEN 
                            CASE 
                                WHEN \`from\` LIKE '+%' THEN SUBSTRING(\`from\`, 2)
                                WHEN \`from\` LIKE '0%' THEN CONCAT('62', SUBSTRING(\`from\`, 2)) 
                                ELSE \`from\` 
                            END
                        ELSE 
                            CASE 
                                WHEN \`to\` LIKE '+%' THEN SUBSTRING(\`to\`, 2)
                                WHEN \`to\` LIKE '0%' THEN CONCAT('62', SUBSTRING(\`to\`, 2)) 
                                ELSE \`to\` 
                            END
                    END`)],
                order: [[Sequelize.literal('lastMessageAt'), 'DESC']],
            });
        } else {
            // Regular device: query only messages for this device
            conversations = await WhatsappHistory.findAll({
                where: { whatsapp_module_id: deviceId },
                attributes: [
                    [Sequelize.fn('MAX', Sequelize.col('createdAt')), 'lastMessageAt'],
                    [Sequelize.literal(`CASE 
                        WHEN isIncoming = 1 THEN 
                            CASE 
                                WHEN \`from\` LIKE '+%' THEN SUBSTRING(\`from\`, 2)
                                WHEN \`from\` LIKE '0%' THEN CONCAT('62', SUBSTRING(\`from\`, 2)) 
                                ELSE \`from\` 
                            END
                        ELSE 
                            CASE 
                                WHEN \`to\` LIKE '+%' THEN SUBSTRING(\`to\`, 2)
                                WHEN \`to\` LIKE '0%' THEN CONCAT('62', SUBSTRING(\`to\`, 2)) 
                                ELSE \`to\` 
                            END
                    END`), 'contactNumber']
                ],
                group: [Sequelize.literal(`CASE 
                        WHEN isIncoming = 1 THEN 
                            CASE 
                                WHEN \`from\` LIKE '+%' THEN SUBSTRING(\`from\`, 2)
                                WHEN \`from\` LIKE '0%' THEN CONCAT('62', SUBSTRING(\`from\`, 2)) 
                                ELSE \`from\` 
                            END
                        ELSE 
                            CASE 
                                WHEN \`to\` LIKE '+%' THEN SUBSTRING(\`to\`, 2)
                                WHEN \`to\` LIKE '0%' THEN CONCAT('62', SUBSTRING(\`to\`, 2)) 
                                ELSE \`to\` 
                            END
                    END`)],
                order: [[Sequelize.literal('lastMessageAt'), 'DESC']],
            });
        }

        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: device?.userId
            }
        });

        const getVendor = await Vendor.findAll({
            where: {
                companyInformationId: getCompany?.id
            }
        })

        // Preload members untuk device's userId aja
        const members = await Member.findAll({
            where: {
                vendorId: {
                    [Op.in]: getVendor.map(v => v.id)
                }
            },
            attributes: ["id", "whatsappNo"],
            include: [{ model: Users, attributes: ["name"] }],
        });

        const getMemberByPhone = (phone) => {
            let clean = phone.replace(/\D/g, "");
            if (clean.startsWith("0")) clean = clean.slice(1);
            if (!clean.startsWith("62")) clean = "62" + clean;
            return members.find(m => {
                let memberPhone = (m.whatsappNo || "").replace(/\D/g, "");
                if (!memberPhone) return false;
                if (memberPhone.startsWith("0")) memberPhone = memberPhone.slice(1);
                if (!memberPhone.startsWith("62")) memberPhone = "62" + memberPhone;
                return memberPhone === clean;
            });
        };

        // For admin official: find last message across all devices
        const findLastMsgForContact = async (contactNumber) => {
            let cleanNumber = contactNumber.replace(/\D/g, "");
            if (cleanNumber.startsWith('0')) cleanNumber = '62' + cleanNumber.slice(1);
        const alternativeNumber = cleanNumber.startsWith('62') ? '0' + cleanNumber.slice(2) : cleanNumber;
        const plusNumber = '+' + cleanNumber;

        // SOLUSI: isolasi per-company. Hanya device waba_official (shared) yang perlu
        // filter berdasarkan member. Device official (per-company) langsung tampilkan semua kontak.
        if (device?.deviceType === 'waba_official') {
            const company = await CompanyInformation.findOne({ where: { userId: device?.userId } });
            const vendors = await Vendor.findAll({ where: { companyInformationId: company?.id } });
            const memberPhones = await Member.findAll({
                where: { vendorId: { [Op.in]: vendors.map(v => v.id) } },
                attributes: ['whatsappNo'],
            });
            const norm = (p) => {
                let c = String(p || '').replace(/\D/g, '');
                if (c.startsWith('0')) c = c.slice(1);
                if (!c.startsWith('62')) c = '62' + c;
                return c;
            };
            const isCompanyMember = memberPhones.some(m => norm(m.whatsappNo) === norm(cleanNumber));
            if (!isCompanyMember) {
                return null;
            }
        }

        let whereCondition;

            if (isAdminOfficial) {
                // Query across ALL official/waba_official devices by admin phone number
                const adminNumber = device.number;
                const normalizedAdmin = adminNumber.startsWith('0')
                    ? '62' + adminNumber.slice(1)
                    : adminNumber;
                const plusAdmin = '+' + normalizedAdmin;
                const altAdmin = normalizedAdmin.startsWith('62') ? '0' + normalizedAdmin.slice(2) : normalizedAdmin;

                whereCondition = {
                    [Op.or]: [
                        { from: [cleanNumber, alternativeNumber, plusNumber] },
                        { to: [cleanNumber, alternativeNumber, plusNumber] }
                    ],
                    [Op.and]: [
                    { [Op.or]: [
                        { from: [adminNumber, normalizedAdmin, plusAdmin, altAdmin, 'OFFICIAL'] },
                        { to: [adminNumber, normalizedAdmin, plusAdmin, altAdmin] }
                    ]}
                    ]
                };
            } else {
                whereCondition = {
                    whatsapp_module_id: deviceId,
                    [Op.or]: [
                        { from: [cleanNumber, alternativeNumber, plusNumber] },
                        { to: [cleanNumber, alternativeNumber, plusNumber] }
                    ]
                };
            }

            return await WhatsappHistory.findOne({
                where: whereCondition,
                order: [['createdAt', 'DESC']]
            });
        };

        const limit = Math.min(parseInt(req.query.limit) || 20, 100);
        const page = parseInt(req.query.page) || 1;
        const total = conversations.length;

        // SOLUSI: isolasi per-company. Hanya device waba_official (shared) yang perlu
        // filter berdasarkan member. Device official (per-company) tampilkan semua kontak.
        let sourceConversations = device?.deviceType === 'waba_official'
            ? conversations.filter(conv => !!getMemberByPhone(conv.getDataValue('contactNumber')))
            : conversations;

        // Server-side search by customer name / phone (search across ALL conversations,
        // bukan cuma halaman yang sudah dimuat di frontend).
        const searchQuery = (req.query.search || '').trim().toLowerCase();
        let searchDigits = searchQuery.replace(/\D/g, '');
        if (searchDigits.startsWith('0')) searchDigits = '62' + searchDigits.slice(1);

        if (searchQuery) {
            sourceConversations = sourceConversations.filter(conv => {
                const contactNumber = conv.getDataValue('contactNumber');
                const member = getMemberByPhone(contactNumber);
                const name = (member?.user?.name || '').toLowerCase();
                if (name.includes(searchQuery)) return true;
                if (searchDigits && contactNumber.includes(searchDigits)) return true;
                return false;
            });
        }

        const contactList = (await Promise.all(sourceConversations.slice((page - 1) * limit, page * limit).map(async (conv) => {
            const contactNumber = conv.getDataValue('contactNumber');
            let cleanNumber = contactNumber.replace(/\D/g, "");
            if (cleanNumber.startsWith('0')) cleanNumber = '62' + cleanNumber.slice(1);
            const alternativeNumber = cleanNumber.startsWith('62') ? '0' + cleanNumber.slice(2) : cleanNumber;
            const plusNumber = '+' + cleanNumber;

            const lastMsg = await findLastMsgForContact(contactNumber);
            if (!lastMsg) return null;

            const member = getMemberByPhone(contactNumber);

            return {
                phone: cleanNumber,
                contactNumber: cleanNumber,
                name: member?.user?.name || cleanNumber,
                memberId: member?.id || null,
                lastMessage: lastMsg.message,
                lastMessageAt: lastMsg.createdAt,
                isIncoming: lastMsg.isIncoming,
                status: lastMsg.status
            };
        }))).filter(Boolean);

        const totalShown = sourceConversations.length;

        res.json({ success: true, data: contactList, total: totalShown, page, hasMore: page * limit < totalShown });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const deleteConversation = async (req, res) => {
    try {
        const { deviceId, contactNumber } = req.body;

        const device = await WhatsappModule.findByPk(deviceId, { attributes: ["id", "userId", "deviceType", "number"] });
        const isAdminOfficial = device?.deviceType === 'waba_official' && device?.userId === null;

        let cleanNumber = contactNumber.replace(/\D/g, "");
        if (cleanNumber.startsWith('0')) cleanNumber = '62' + cleanNumber.slice(1);
        const alternativeNumber = cleanNumber.startsWith('62') ? '0' + cleanNumber.slice(2) : cleanNumber;
        const plusNumber = '+' + cleanNumber;

        let whereCondition;

        if (isAdminOfficial) {
            const adminNumber = device.number;
            const normalizedAdmin = adminNumber.startsWith('0')
                ? '62' + adminNumber.slice(1)
                : adminNumber;
            const plusAdmin = '+' + normalizedAdmin;
            const altAdmin = normalizedAdmin.startsWith('62') ? '0' + normalizedAdmin.slice(2) : normalizedAdmin;

            whereCondition = {
                [Op.and]: [
                    { [Op.or]: [
                        { from: [cleanNumber, alternativeNumber, plusNumber] },
                        { to: [cleanNumber, alternativeNumber, plusNumber] }
                    ]},
                    { [Op.or]: [
                        { from: [adminNumber, normalizedAdmin, plusAdmin, altAdmin, 'OFFICIAL'] },
                        { to: [adminNumber, normalizedAdmin, plusAdmin, altAdmin] }
                    ]}
                ]
            };
        } else {
            whereCondition = {
                whatsapp_module_id: deviceId,
                [Op.or]: [
                    { from: [cleanNumber, alternativeNumber, plusNumber] },
                    { to: [cleanNumber, alternativeNumber, plusNumber] }
                ]
            };
        }

        await WhatsappHistory.destroy({ where: whereCondition });

        res.json({ success: true, message: "Percakapan dihapus" });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const getCustomerChats = async (req, res) => {
    try {
        const { deviceId, page = 1, pageSize = 20 } = req.query;
        const offset = (parseInt(page) - 1) * parseInt(pageSize);
        const limit = parseInt(pageSize);

        const device = await WhatsappModule.findByPk(deviceId, {
            attributes: ["id", "userId"],
        });
        if (!device) return res.json({ success: false, message: "Device tidak ditemukan" });

        const { count, rows: members } = await Member.findAndCountAll({
            where: { userId: device.userId },
            attributes: ["id", "whatsappNo"],
            include: [{
                model: Users,
                attributes: ["name"],
            }],
            limit,
            offset,
            order: [["id", "ASC"]],
        });

        const contactList = [];

        for (const m of members) {
            const phone = (m.whatsappNo || "").replace(/\D/g, "");
            if (!phone) continue;

            let normalized = phone;
            if (normalized.startsWith("0")) normalized = "62" + normalized.slice(1);
            if (!normalized.startsWith("62")) normalized = "62" + normalized;
            const plus = "+" + normalized;
            const zero = "0" + normalized.slice(2);

            const lastMsg = await WhatsappHistory.findOne({
                where: {
                    whatsapp_module_id: deviceId,
                    [Op.or]: [
                        { from: [normalized, plus, zero] },
                        { to: [normalized, plus, zero] },
                    ],
                },
                attributes: ["message", "createdAt", "isIncoming", "status"],
                order: [["createdAt", "DESC"]],
            });

            contactList.push({
                id: m.id,
                name: m.user?.name || phone,
                phone: normalized,
                lastMessage: lastMsg?.message || null,
                lastMessageAt: lastMsg?.createdAt || null,
                isIncoming: lastMsg?.isIncoming || false,
                status: lastMsg?.status || null,
            });
        }

        contactList.sort((a, b) => {
            if (!a.lastMessageAt) return 1;
            if (!b.lastMessageAt) return -1;
            return new Date(b.lastMessageAt) - new Date(a.lastMessageAt);
        });

        res.json({
            success: true,
            data: contactList,
            total: count,
            page: parseInt(page),
            pageSize: limit,
            hasMore: offset + limit < count,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const getMessages = async (req, res) => {
    try {
        const { deviceId, contactNumber } = req.query;

        const device = await WhatsappModule.findByPk(deviceId, { attributes: ["id", "userId", "deviceType", "number"] });
        const isAdminOfficial = device?.deviceType === 'waba_official' && device?.userId === null;

        // Normalize search number
        let cleanNumber = contactNumber.replace(/\D/g, ""); // strip anything non-digit
        if (cleanNumber.startsWith('0')) cleanNumber = '62' + cleanNumber.slice(1);

        const alternativeNumber = cleanNumber.startsWith('62') ? '0' + cleanNumber.slice(2) : cleanNumber;
        const plusNumber = '+' + cleanNumber;

        let whereCondition;

        if (isAdminOfficial) {
            // Admin official: find all messages involving this contact AND the admin's phone number
            const adminNumber = device.number;
            const normalizedAdmin = adminNumber.startsWith('0')
                ? '62' + adminNumber.slice(1)
                : adminNumber;
            const plusAdmin = '+' + normalizedAdmin;
            const altAdmin = normalizedAdmin.startsWith('62') ? '0' + normalizedAdmin.slice(2) : normalizedAdmin;

            whereCondition = {
                [Op.and]: [
                    { [Op.or]: [
                        { from: [cleanNumber, alternativeNumber, plusNumber] },
                        { to: [cleanNumber, alternativeNumber, plusNumber] }
                    ]},
                    { [Op.or]: [
                        { from: [adminNumber, normalizedAdmin, plusAdmin, altAdmin, 'OFFICIAL'] },
                        { to: [adminNumber, normalizedAdmin, plusAdmin, altAdmin] }
                    ]}
                ]
            };
        } else {
            whereCondition = {
                whatsapp_module_id: deviceId,
                [Op.or]: [
                    { from: [cleanNumber, alternativeNumber, plusNumber] },
                    { to: [cleanNumber, alternativeNumber, plusNumber] }
                ]
            };
        }

        const limit = Math.min(parseInt(req.query.limit) || 20, 100);
        const page = parseInt(req.query.page) || 1;

        const total = await WhatsappHistory.count({ where: whereCondition });

        const rows = await WhatsappHistory.findAll({
            where: whereCondition,
            order: [['createdAt', 'DESC']],
            limit,
            offset: (page - 1) * limit
        });

        res.json({ success: true, data: rows.reverse(), total, page, hasMore: page * limit < total });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const sendMessage = async (req, res) => {
    try {
        const { deviceId, to, message } = req.body;

        const device = await WhatsappModule.findByPk(deviceId);
        if (!device) return res.status(404).json({ success: false, message: "Device not found" });

        // Normalize to 62 format
        let normalizedTo = to.replace(/\D/g, "");
        if (normalizedTo.startsWith("0")) normalizedTo = "62" + normalizedTo.slice(1);
        if (!normalizedTo.startsWith("62")) normalizedTo = "62" + normalizedTo;

        let result;
        if (device.deviceType === 'waba_official' && device.userId === null) {
            result = await WhatsappClient.sendDirectOfficialAdminMessage([
                { number: normalizedTo, message: message }
            ]);
        } else if (device.deviceType === 'waba_official') {
            result = await WhatsappClient.sendMessage([
                { number: normalizedTo, message: message }
            ], device.token, undefined, device.id);
        } else {
            result = await WhatsappClient.sendMessage([
                { number: normalizedTo, message: message }
            ], device.token, undefined, device.id);
        }

        if (result.success) {
            res.json({ success: true, message: "Pesan terkirim" });
        } else {
            res.status(400).json({ success: false, message: result.message });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const markAsRead = async (req, res) => {
    try {
        const { deviceId, contactNumber } = req.body;

        const device = await WhatsappModule.findByPk(deviceId, { attributes: ["id", "userId", "deviceType", "number"] });
        const isAdminOfficial = device?.deviceType === 'waba_official' && device?.userId === null;

        let cleanNumber = contactNumber.replace(/\D/g, "");
        if (cleanNumber.startsWith('0')) cleanNumber = '62' + cleanNumber.slice(1);
        const alternativeNumber = cleanNumber.startsWith('62') ? '0' + cleanNumber.slice(2) : cleanNumber;
        const plusNumber = '+' + cleanNumber;

        let whereCondition;

        if (isAdminOfficial) {
            const adminNumber = device.number;
            const normalizedAdmin = adminNumber.startsWith('0')
                ? '62' + adminNumber.slice(1)
                : adminNumber;
            const plusAdmin = '+' + normalizedAdmin;
            const altAdmin = normalizedAdmin.startsWith('62') ? '0' + normalizedAdmin.slice(2) : normalizedAdmin;

            whereCondition = {
                isIncoming: true,
                status: { [Op.ne]: 'read' },
                [Op.and]: [
                    { from: [cleanNumber, alternativeNumber, plusNumber] },
                    { [Op.or]: [
                        { from: [adminNumber, normalizedAdmin, plusAdmin, altAdmin] },
                        { to: [adminNumber, normalizedAdmin, plusAdmin, altAdmin] }
                    ]}
                ]
            };
        } else {
            whereCondition = {
                whatsapp_module_id: deviceId,
                isIncoming: true,
                status: { [Op.ne]: 'read' },
                from: [cleanNumber, alternativeNumber, plusNumber]
            };
        }

        await WhatsappHistory.update(
            { status: 'read' },
            { where: whereCondition }
        );

        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const getBalance = async (req, res) => {
    try {
        const { deviceId } = req.query;
        const device = await WhatsappModule.findByPk(deviceId, {
            include: {
                model: Users,
                include: { model: CompanyInformation }
            }
        });

        if (!device || !device.user || !device.user.company_information) {
            return res.json({ success: true, balance: 0.00 });
        }

        res.json({ success: true, balance: parseFloat(device.user.company_information.wa_balance) || 0.00 });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const createTopUp = async (req, res) => {
    try {
        const { deviceId, amount, paymentMethod = 'QRIS' } = req.body;
        const device = await WhatsappModule.findByPk(deviceId, {
            include: {
                model: Users,
                include: { model: CompanyInformation }
            }
        });

        if (!device || !device.user) {
            return res.json({ success: false, message: "Device tidak ditemukan" });
        }

        // Cancel any previous PENDING top-up invoices for this user
        await BussinessHistoryPayment.update(
            { status: "CANCEL" },
            {
                where: {
                    userId: device.userId,
                    paymentType: "whatsapp_topup",
                    status: "PENDING",
                },
            }
        );

        const invoiceId = `INV-WA-${Date.now()}`;

        const history = await BussinessHistoryPayment.create({
            title: "Top Up Saldo WhatsApp",
            invoiceId: invoiceId,
            paymentType: "whatsapp_topup",
            paymentMethod: paymentMethod,
            amount: parseFloat(amount),
            status: "PENDING",
            userId: device.userId,
            payload: JSON.stringify({
                userId: device.userId,
                companyId: device.user?.company_information?.id || null,
                description: "Top Up Saldo WhatsApp",
                deviceId: deviceId
            })
        });

        // Manual payment - skip Tripay, generate unique code
        if (paymentMethod.startsWith('MANUAL_')) {
            const uniqueCode = String(Math.floor(100 + Math.random() * 900));
            const totalAmount = parseFloat(amount) + parseInt(uniqueCode);
            await history.update({
                amount: totalAmount,
                payload: JSON.stringify({ ...JSON.parse(history.payload || '{}'), uniqueCode, originalAmount: parseFloat(amount) })
            });
            return res.json({
                success: true,
                message: "Instruksi pembayaran berhasil dibuat",
                data: { isManual: true, invoiceId, uniqueCode, totalAmount, originalAmount: parseFloat(amount) }
            });
        }

        const result = await setPaymentTripayBusiness({
            user: device.user,
            amount: parseFloat(amount),
            history: history,
            paymentMethod: paymentMethod,
            title: "Top Up Saldo WhatsApp"
        });

        if (result.success) {
            // Note: history is already updated inside setPaymentTripayBusiness
            // including amount (with fee), payload (tripay & originalAmount), and paymentUrl.

            res.json({
                success: true,
                message: "Instruksi pembayaran berhasil dibuat",
                data: {
                    link_url: result.paymentUrl?.replace("https://", "") || "",
                    link_id: history.paymentId,
                    tripay: result.data
                }
            });
        } else {
            res.json({ success: false, message: result.message });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const getBalanceHistory = async (req, res) => {
    try {
        const { deviceId } = req.query;
        const pageNum = parseInt(req.query.page) || 1;
        const limitNum = parseInt(req.query.limit) || 10;
        const device = await WhatsappModule.findByPk(deviceId, {
            include: {
                model: Users,
                include: { model: CompanyInformation }
            }
        });

        if (!device || !device.user || !device.user.company_information) {
            return res.json({ success: false, message: "Device tidak ditemukan" });
        }

        const offset = (pageNum - 1) * limitNum;

        const history = await WhatsappBalanceHistory.findAndCountAll({
            where: {
                company_information_id: device.user.company_information.id
            },
            order: [['createdAt', 'DESC']],
            limit: limitNum,
            offset: offset
        });

        res.json({
            success: true,
            data: history.rows,
            total: history.count,
            totalPages: Math.ceil(history.count / limitNum),
            currentPage: pageNum
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const getMedia = async (req, res) => {
    try {
        const { mediaId } = req.params;
        const { deviceId } = req.query;

        // 1. Media mungkin sudah pernah disalin ke gallery (api.mybridge.co.id).
        const rows = await WhatsappHistory.findAll({
            where: { rawResponse: { [Op.like]: `%/${mediaId}%` } },
            attributes: ["id", "rawResponse"],
            limit: 20,
        });
        for (const row of rows) {
            try {
                const raw = typeof row.rawResponse === "string" ? JSON.parse(row.rawResponse) : row.rawResponse;
                if (raw?.storedUrl) return res.redirect(raw.storedUrl);
            } catch { /* ignore */ }
        }

        // 2. Belum ada salinan -> ambil dari Meta.
        let token = process.env.ACCESS_TOKEN_WA;
        if (deviceId) {
            const device = await WhatsappModule.findByPk(deviceId, { attributes: ["token", "deviceType", "userId"] });
            token = resolveWaToken(device);
        }

        // 3. Simpan permanen ke gallery supaya load berikutnya langsung dari api.mybridge.co.id.
        const mimeType = rows[0] ? (() => { try { return JSON.parse(rows[0].rawResponse)?.mimeType; } catch { return null; } })() : null;
        const stored = await downloadAndStoreWaMedia({
            mediaUrl: `https://graph.facebook.com/v22.0/${mediaId}`,
            mimeType,
            token,
        });

        if (stored.success) {
            // Catat storedUrl ke semua baris riwayat yang memakai media ini.
            await Promise.all(rows.map(async (row) => {
                try {
                    const raw = typeof row.rawResponse === "string" ? JSON.parse(row.rawResponse) : row.rawResponse;
                    if (raw && !raw.storedUrl) {
                        await row.update({ rawResponse: JSON.stringify({ ...raw, storedUrl: stored.url }) });
                    }
                } catch { /* ignore */ }
            }));
            return res.redirect(stored.url);
        }

        // 4. Fallback: stream langsung dari Meta bila upload ke gallery gagal.
        const metaResp = await axios.get(`https://graph.facebook.com/v22.0/${mediaId}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        const downloadUrl = metaResp.data?.url;
        if (!downloadUrl) return res.status(404).json({ success: false, message: "Media not found" });

        const mediaResp = await axios.get(downloadUrl, {
            headers: { Authorization: `Bearer ${token}` },
            responseType: "stream",
        });

        res.setHeader("Content-Type", mediaResp.headers["content-type"] || metaResp.data.mime_type || "application/octet-stream");
        res.setHeader("Cache-Control", "public, max-age=86400");
        mediaResp.data.pipe(res);
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const getTopUpHistory = async (req, res) => {
    try {
        const { deviceId } = req.query;
        const pageNum = parseInt(req.query.page) || 1;
        const limitNum = parseInt(req.query.limit) || 10;
        const device = await WhatsappModule.findByPk(deviceId);

        if (!device) {
            return res.json({ success: false, message: "Device tidak ditemukan" });
        }

        const offset = (pageNum - 1) * limitNum;

        const history = await BussinessHistoryPayment.findAndCountAll({
            where: {
                userId: device.userId,
                paymentType: 'whatsapp_topup'
            },
            order: [['createdAt', 'DESC']],
            limit: limitNum,
            offset: offset
        });

        res.json({
            success: true,
            data: history.rows,
            total: history.count,
            totalPages: Math.ceil(history.count / limitNum),
            currentPage: pageNum
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
