import WhatsappHistory from "../../models/WhatsappHistory.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Users from "../../models/Users.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import WhatsappBalanceHistory from "../../models/WhatsappBalanceHistory.js";
import { setPaymentTripayBusiness } from "../../helper/paymentGetway.js";
import { Sequelize, Op } from "sequelize";
import WhatsappClient from "../../helper/WhatsapClient.js";

export const getConversations = async (req, res) => {
    try {
        const { deviceId } = req.query;

        const conversations = await WhatsappHistory.findAll({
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

        // Get latest message for each contact
        const contactList = await Promise.all(conversations.map(async (conv) => {
            const contactNumber = conv.getDataValue('contactNumber');
            let cleanNumber = contactNumber.replace(/\D/g, "");
            if (cleanNumber.startsWith('0')) cleanNumber = '62' + cleanNumber.slice(1);
            const alternativeNumber = cleanNumber.startsWith('62') ? '0' + cleanNumber.slice(2) : cleanNumber;
            const plusNumber = '+' + cleanNumber;
            
            const lastMsg = await WhatsappHistory.findOne({
                where: {
                    whatsapp_module_id: deviceId,
                    [Op.or]: [
                        { from: [cleanNumber, alternativeNumber, plusNumber] },
                        { to: [cleanNumber, alternativeNumber, plusNumber] }
                    ]
                },
                order: [['createdAt', 'DESC']]
            });

            return {
                contactNumber,
                lastMessage: lastMsg.message,
                lastMessageAt: lastMsg.createdAt,
                isIncoming: lastMsg.isIncoming,
                status: lastMsg.status
            };
        }));

        res.json({ success: true, data: contactList });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const getMessages = async (req, res) => {
    try {
        const { deviceId, contactNumber } = req.query;
        
        // Normalize search number
        let cleanNumber = contactNumber.replace(/\D/g, ""); // strip anything non-digit
        if (cleanNumber.startsWith('0')) cleanNumber = '62' + cleanNumber.slice(1);
        
        const alternativeNumber = cleanNumber.startsWith('62') ? '0' + cleanNumber.slice(2) : cleanNumber;
        const plusNumber = '+' + cleanNumber;

        const messages = await WhatsappHistory.findAll({
            where: {
                whatsapp_module_id: deviceId,
                [Op.or]: [
                    { from: [cleanNumber, alternativeNumber, plusNumber] },
                    { to: [cleanNumber, alternativeNumber, plusNumber] }
                ]
            },
            order: [['createdAt', 'ASC']]
        });

        res.json({ success: true, data: messages });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const sendMessage = async (req, res) => {
    try {
        const { deviceId, to, message } = req.body;

        const device = await WhatsappModule.findByPk(deviceId);
        if (!device) return res.status(404).json({ success: false, message: "Device not found" });

        let result;
        // Jika device adalah official admin (userId null), gunakan function khusus
        if (device.deviceType === 'official' && device.userId === null) {
            result = await WhatsappClient.sendDirectOfficialAdminMessage([
                { number: to, message: message }
            ]);
        } else {
            result = await WhatsappClient.sendMessage([
                { number: to, message: message }
            ], device.token);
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
        
        let cleanNumber = contactNumber.replace(/\D/g, "");
        if (cleanNumber.startsWith('0')) cleanNumber = '62' + cleanNumber.slice(1);
        const alternativeNumber = cleanNumber.startsWith('62') ? '0' + cleanNumber.slice(2) : cleanNumber;
        const plusNumber = '+' + cleanNumber;

        await WhatsappHistory.update(
            { status: 'read' },
            {
                where: {
                    whatsapp_module_id: deviceId,
                    isIncoming: true,
                    status: { [Op.ne]: 'read' },
                    from: [cleanNumber, alternativeNumber, plusNumber]
                }
            }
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
