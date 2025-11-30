import Package from '../models/Package.js';
import PackageList from '../models/PackageList.js';
import * as Sentry from "@sentry/node";
import PaymentMethod from '../models/PaymentMethod.js';
import { Op, Sequelize } from 'sequelize';
import Vendor from '../models/Vendor.js';
import VendorVoucher from '../models/VendorVoucher.js';
import dotenv from "dotenv"
import axios from 'axios';
import HistoryPayment from '../models/HistoryPayment.js';
import { paramsLogins, setExpiresDatePlif } from '../helper/HelperAll.js';
import { transporter } from '../config/Mailer.js';
import qs from "qs";
import fs from "fs"
import { sendNotifUser } from '../helper/WebPush.js';
import VendorVoucherComment from '../models/VendorVoucherComment.js';
import JournalVoucher from '../models/JournalVoucher.js';
import CompanyInformation from '../models/CompanyInformation.js';
import VendorMikrotik from '../models/VendorMikrotik.js';
import { RouterOSAPI } from 'node-routeros';
import VendorPackage from '../models/VendorPackage.js';
import MappingProfile from '../models/MappingProfile.js';
dotenv.config();

export const testRouterClient = async (req, res) => {
    try {
        const message = {
            icon: 'success',
            title: 'Berhasil',
            message: `Whatsapp berhasil terhubung`,
            type: 'notif',
            isState: true,
            role: 'vendor',
            state: {
                key: 'qrScan',
                value: 1
            },
            isStore: false,
        };
        await sendNotifUser([req.userId], message)
        // t(`message-${req.userId}`,message)
        return res.json({
            success: true,
            message: 'Success',
        })
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const getListPackages = async (req, res) => {
    try {
        const packages = await Package.findAll({
            include: {
                model: PackageList
            }
        })

        return res.json({
            success: true,
            data: packages
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const getPaymentMethodList = async (req, res) => {
    try {
        const list = await PaymentMethod.findAll({
            where: {}
        })

        return res.json({
            success: true,
            data: list
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const getListVendor = async (req, res) => {
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
            field = null
        } = req.query



        let whereCondition = {
            where: {
                status: 1,
            },
            include: [
                {
                    model: VendorVoucher,
                    attributes: ['id', 'vendorId'],
                    required: true
                }
            ],
            attributes: ['name', 'vendorCode', 'vendorLogo', 'id', 'createdAt', 'address'],
            order: [['createdAt', 'DESC']],
        }

        let count = await Vendor.findAll(whereCondition)

        whereCondition['offset'] = (Number(page) - 1) * Number(pageSize)
        whereCondition['limit'] = Number(pageSize)

        if (field) {
            whereCondition['attributes'] = field.split(',')
        }

        if (search) {
            whereCondition['where'] = {
                status: 1,
                [Op.or]: {
                    name: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }


        const data = await Vendor.findAll(whereCondition)

        return res.json({
            success: true,
            data: {
                count: count.length,
                rows: data,
            }
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const getVoucherList = async (req, res) => {
    try {
        const vendorId = req.params.id
        // return res.json(vendorId)
        const {
            search = null,
            pageSize = 10,
            page = 1
        } = req.query

        const getVendor = await Vendor.findOne({
            where: {
                vendorCode: vendorId
            },
            attributes: ['name', 'id', 'vendorLogo', 'vendorCode', 'address', 'status', 'bannerImage', 'shopDescription'],
            include: {
                model: CompanyInformation,
                attributes: ['id', 'name', 'address']
            }
        })

        // return res.json(getVendor)

        let totalSold = await HistoryPayment.count({
            where: {
                status: 'SUCCESS',
                paymentType: 'purchase_voucher',
                vendorId: getVendor.id
            }
        })

        if (!getVendor) {
            return res.json({
                success: false,
                message: 'Vendor not found'
            })
        }

        let whereCondition = {
            vendorId: getVendor.id
        }

        if (search) {
            whereCondition = {
                vendorId: getVendor.id,
                [Op.or]: {
                    name: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        let voucherList = await VendorVoucher.findAndCountAll({
            where: whereCondition,
            order: [['createdAt', 'DESC']],
            raw: true,
            nest: true
        })

        const result = await VendorVoucherComment.findAll({
            where: {
                vendorId: getVendor.id
            },
            attributes: [
                [Sequelize.fn('AVG', Sequelize.col('rating')), 'avgRating'],
                [Sequelize.fn('COUNT', Sequelize.col('id')), 'totalComments']
            ]
        });

        return res.json({
            success: true,
            data: voucherList,
            vendor: getVendor,
            totalRate: result.length > 0 ? result[0] : null,
            totalSold,
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const checkoutVoucher = async (req, res) => {
    try {
        const { voucherId, email, whatsappNo } = req.body
        const voucher = await VendorVoucher.findOne({
            where: {
                id: voucherId
            },
            include: {
                model: Vendor,
            },
            raw: true,
            nest: true
        })

        let adminFee = voucher.price * (10 / 100)

        const invoiceId = generateInvoiceVcr()
        let baseURrl = process.env.NODE_ENV == 'development' ?
            'https://bigflip.id/big_sandbox_api/v2/pwf/bill' :
            'https://bigflip.id/api/v2/pwf/bill'

        const btoaEncode = btoa(`${process.env.SECRET_FLIP_KEY}:`)

        let config = {
            method: 'POST',
            maxBodyLength: Infinity,
            url: baseURrl,
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Accept': 'application/json',
                'Authorization': 'Basic ' + btoaEncode
            },
            data: qs.stringify({
                title: invoiceId,
                type: "SINGLE",
                step: "3",
                redirect_url: "https://wiku.my.id/checkout_status?code=" + invoiceId,
                sender_name: email.split('@')[0],
                sender_email: email,
                amount: voucher.price,
                expired_date: setExpiresDatePlif(1),
                is_address_required: 0,
                is_phone_number_required: 0,
                sender_bank: "qris",
                sender_bank_type: "wallet_account"
            })
        }

        await axios.request(config)
            .then(async (response) => {
                const createPayment = await HistoryPayment.create({
                    invoiceId: invoiceId,
                    paymentId: response.data.link_id,
                    paymentUrl: response.data.payment_url,
                    payload: JSON.stringify({
                        amount: voucher.price,
                        voucherId: voucher.id,
                        voucherName: voucher.name,
                        email: email,
                        whatsappNo: whatsappNo,
                        name: email.split('@')[0]
                    }),
                    title: `Pembelian voucher`,
                    name: email,
                    referenceId: voucher.id,
                    paymentType: 'purchase_voucher',
                    amount: voucher.price,
                    description: '',
                    adminFee: adminFee,
                    status: 'PENDING',
                    monthYear: null,
                    vendorId: voucher.vendorId
                });

                const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT)
                transports.sendMail({
                    from: `Wiku ID <${process.env.SMTP_USERNAME}>`, // sender address
                    to: email,
                    subject: 'Pembelian voucher',
                    context: {
                        name: email.split('@')[0],
                        vendorName: voucher.vendor.name,
                        invoice_id: invoiceId,
                        harga: new Intl.NumberFormat('id-ID', {
                            style: 'currency',
                            currency: 'IDR',
                            maximumFractionDigits: 0
                        }).format(voucher.price),
                        tanggal: new Intl.DateTimeFormat('id-ID', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                        }).format(createPayment.createdAt),
                        status: 'PENDING',
                        url: response.data.payment_url
                    },
                    template: 'notif_pending', // html body
                });

                return res.json({
                    success: true,
                    paymentUrl: createPayment.paymentUrl,
                    invoiceId: createPayment.invoiceId
                })
            })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

const generateInvoiceVcr = () => {
    const timestamp = new Date().getTime() // Dapatkan timestamp saat ini
    return `VCR-${timestamp}`;
}


export const getCheckoutStatus = async (req, res) => {
    try {
        const invoiceId = req.query.invoiceId

        let history = await HistoryPayment.findOne({
            where: {
                invoiceId: invoiceId,
                paymentType: 'purchase_voucher'
            }
        })
        if (history) {
            let payloads = JSON.parse(history.payload)
            const voucher = await VendorVoucher.findOne({
                where: {
                    id: payloads?.['voucherId']
                },
                attributes: ['id', 'name']
            })
            history.dataValues['voucher'] = voucher
        }
        return res.json({
            success: true,
            data: history
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const resetJournal = async (req, res) => {
    try {
        const getHistory = await HistoryPayment.findAll({
            where: {
                status: 'SUCCESS',
                paymentType: 'payment_subscription',
                vendorId: 14,
                monthYear: '2025-06'
            }
        })
        let output = []
        for (let i = 0; i < getHistory.length; i++) {
            const item = getHistory[i];
            const getJournal = await JournalVoucher.findOne({
                where: {
                    referenceId: item.id,
                }
            })
            if (!getJournal) {
                output.push(item)
            }
        }

        const getJournals = await JournalVoucher.findAll({
            where: {
                vendorId: 14,
            }
        })

        res.json({
            success: true,
            message: 'Success',
            history: output
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


export const updateScript = async (req, res) => {
    try {
        const getAllVendor = await Vendor.findAll({
            attributes: ['id', 'name', 'vendorCode', 'companyInformationId'],
            include: {
                model: VendorMikrotik,
                where: {
                    accessType: 'public'
                }
            }
        })

        let output = []
        for (let i = 0; i < getAllVendor.length; i++) {
            const element = getAllVendor[i];
            if (element.vendor_mikrotik) {
                const getMapping = await MappingProfile.findOne({
                    include: {
                        model: VendorPackage,
                        where: {
                            type: 'voucher',
                        },
                        required: true
                    },
                    where: {
                        vendorMikrotikId: element.vendor_mikrotik.id
                    }
                })
                if (getMapping && getMapping.profile) {
                    const clientMikrotik = new RouterOSAPI(paramsLogins(element.vendor_mikrotik));
                    try {
                        await clientMikrotik.connect()
                        const getProfile = await clientMikrotik.write('/ip/hotspot/user/profile/print', [
                            `?name=${getMapping.profile}`
                        ])
                        if (getProfile.length > 0) {
                            let currentOnLogin = getProfile[0]['on-login'] || ""

                            // 2. Script baru yang ingin ditambahkan
                            const newScript = `/tool fetch url="https://api.wiku.my.id/activate_user/?vendorCode=${element.vendorCode}&username=\$user" http-method=get output=none;`
                            if (!currentOnLogin.includes("https://api.wiku.my.id/activate_user")) {
                                let updatedScript = currentOnLogin.trim()

                                if (updatedScript !== "" && !updatedScript.endsWith(";")) {
                                    updatedScript += ";"
                                }

                                updatedScript += newScript
                                await clientMikrotik.write('/ip/hotspot/user/profile/set', [
                                    `numbers=${getProfile[0].id}`,
                                    `on-login=${updatedScript}`
                                ])
                                output.push({
                                    name : element.name,
                                    script : updatedScript
                                })

                                console.log("Berhasil update script on-login")
                            } else {
                                console.log("Script sudah ada, tidak ditambahkan")
                            }
                        }
                    } catch (error) {
                        console.log(error)
                    } finally {
                        await clientMikrotik.close()
                    }
                    // output.push(getMapping)
                }
            }
        }

        return res.json(output)
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}