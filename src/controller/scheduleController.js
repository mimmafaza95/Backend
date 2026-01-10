import BussinessHistoryPayment from "../models/BussinessHistoryPayment.js"
import Vendor from "../models/Vendor.js"
import VendorSubscription from "../models/VendorSubscription.js"
import { DateTime } from "luxon";

import qs from "qs"
import { exec } from "child_process";
import dirname from "../config/dirname.js";
import fs from "fs/promises";
import path from "path";

import {
    generateInvoiceID,
    generateInvoiceIDCustomer,
} from "../helper/HelperAll.js"

import Users from "../models/Users.js"
import Package from "../models/Package.js"
import { transporter } from "../config/Mailer.js"
import axios from "axios"
import VendorBilling from "../models/VendorBilling.js"
import HistoryPayment from "../models/HistoryPayment.js"
import Member from "../models/Member.js"
import * as Sentry from "@sentry/node";
import { Op } from "sequelize";
import RekeningVendor from "../models/RekeningVendor.js";
import WhatsappModule from "../models/WhatsappModule.js";
import nodemailer from "nodemailer"
import { createJobsBilling } from "../helper/job/JobsBilling.js";
import { createJobsSuspendMember } from "../helper/job/JobsSuspendMember.js";
import CompanyInformation from "../models/CompanyInformation.js";
import TaxMasters from "../models/TaxModule.js";
import HistoryPaymentDetail from "../models/HistoryPaymentDetail.js";

// di jalankan 1 kali sehari setiap jam 1 malam
export const scheduleVendorSubscription = async (req, res) => {
    try {
        if (req.query.params === '7h3W0rLd1nY0urH4n') {
            const getSubscript = await VendorSubscription.findAll({
                include: [
                    {
                        model: Users,
                        attributes: ['id', 'name', 'email'],
                    },
                    {
                        model: Package,
                        required: true,
                        attributes: ['id', 'name', 'slug', 'price'],
                        where: {
                            slug: {
                                [Op.not]: 'free'
                            }
                        }
                    }
                ],
                where: {
                    status: 'active',
                    paymentStatus: 'PENDING',
                },
                attributes: ['id', 'startDate', 'endDate', 'status', 'paymentStatus', 'userId'],
            })

            res.json({
                success: true,
            })

            const tanggalSekarang = DateTime.now().setZone('Asia/Jakarta');
            for (let i = 0; i < getSubscript.length; i++) {
                try {
                    if (DateTime.fromISO(getSubscript[i].endDate).plus({ days: 5 }).toFormat('yyyy-LL-dd') == tanggalSekarang.toFormat('yyyy-LL-dd')) {
                        const getCompany = await CompanyInformation.findOne({
                            where: {
                                userId: getSubscript[i].userId
                            }
                        })

                        if (getCompany.length > 0) {
                            await CompanyInformation.update({
                                status: 0
                            }, {
                                where: {
                                    id: getCompany.id
                                }
                            })
                        }

                        const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT)
                        transports.sendMail({
                            from: `${getSubscript[i].user.name} <adehotspot2@gmail.com>`, // sender address
                            to: getSubscript[i].user.email, // list of receivers
                            subject: 'Akun Anda Di Batasi',
                            context: {
                                vendorLogo: `https://wiku.my.id/img/wiku.png`,
                                content: `<div style="font-family: Arial, sans-serif;">
                                <p style="text-align: center; line-height: 1;"><span style="color: red; background-color: #ffffff; font-size: 10pt;">Pembatasan AKun</span></p>
                                <p style="line-height: 1; text-align: left;"><span style="background-color: #ffffff; color: #333333;">Kepada Yth, </span><strong>${getSubscript[i]?.['user']?.['name'] ?? ''}</strong></p>
                                <p style="margin: 0px 0px 10px; color: #333333; background-color: #ffffff;">
                                    Kami ingin memberitahukan bahwa hingga saat ini kami belum menerima pembayaran Anda untuk perpanjangan paket dengan jatuh tempo pada ${tanggalSekarang.toFormat('yyyy-LL-dd')}.
                                </p>
                                <p style="margin: 0px 0px 10px; color: #333333; background-color: #ffffff;">
                                    Karena itu, dengan berat hati kami terpaksa melakukan pembatasan akses akun Anda sesuai dengan ketentuan yang berlaku. Untuk dapat mengaktifkan kembali layanan, silakan segera melakukan pembayaran.
                                </p>
                                <p style="font-size: 14px;">Jika pembayaran telah dilakukan, layanan Anda akan diaktifkan kembali secara otomatis dalam waktu 1 x 24 jam.</p>
                                <p style="font-size: 14px;">Terima kasih atas kepercayaan Anda menggunakan layanan kami.</p>
                                <p style="font-size: 14px;">Salam hangat,<br /><strong>Wiku ID</strong></p>
                                </div>`
                            },
                            template: 'reminder_member', // html body
                        });
                    }
                } catch (error) {
                    throw error
                }
            }
        } else {
            return res.status(403).json({
                success: false,
                message: "Forbidden"
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}


// ingatkan vendor untuk perpanjang paket
export const reminderVendor = async (req, res) => {
    try {
        if (req.query.params === '7h3W0rLd1nY0urH4n') {
            const tanggalSekarang = DateTime.now().setZone('Asia/Jakarta');
            const getSubscript = await VendorSubscription.findAll({
                include: [
                    {
                        model: Users,
                        attributes: ['id', 'name', 'email'],
                    },
                    {
                        model: Package,
                        required: true,
                        attributes: ['id', 'name', 'slug', 'price'],
                        where: {
                            slug: {
                                [Op.not]: 'free'
                            }
                        }
                    }
                ],
                where: {
                    status: 'active',
                },
                attributes: ['id', 'startDate', 'endDate', 'status', 'paymentStatus', 'userId', 'price'],
                order: [['createdAt', 'DESC']]
            })

            let output = []
            for (let i = 0; i < getSubscript.length; i++) {
                try {
                    // return res.json(getSubscript[i].endDate)
                    if (getSubscript[i].endDate == tanggalSekarang.toFormat('yyyy-LL-dd')) {
                        output.push({
                            endDate: getSubscript[i].endDate,
                            sekarang: tanggalSekarang.toFormat('yyyy-LL-dd'),
                            name: getSubscript[i].user.name
                        })
                        const invoiceId = generateInvoiceID()
                        const btoaEncode = btoa(`${process.env.SECRET_FLIP_KEY}:`)
                        let baseURrl = process.env.NODE_ENV == 'development' ?
                            'https://bigflip.id/big_sandbox_api/v2/pwf/bill' :
                            'https://bigflip.id/api/v2/pwf/bill';
                        
                        if(getSubscript[i].price == 0){
                            getSubscript[i].dataValues.price = getSubscript[i].package.price
                            await VendorSubscription.update({
                                price : getSubscript[i].package.price
                            },{
                                where : {
                                    id : getSubscript[i].id
                                }
                            })
                        }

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
                                step: "2",
                                sender_name: getSubscript[i].user.name,
                                sender_email: getSubscript[i].user.email,
                                amount: getSubscript[i].price,
                                expired_date: tanggalSekarang.plus({ days: 30 }).toFormat('yyyy-LL-dd HH:mm'),
                                is_address_required: 0,
                                is_phone_number_required: 0,
                            })
                        }

                        await axios.request(config).then(async (response) => {
                            await VendorSubscription.update({
                                paymentStatus: 'PENDING',
                            }, {
                                where: {
                                    id: getSubscript[i].id
                                }
                            })

                            const getPaymentList = await BussinessHistoryPayment.create({
                                title: "Perpanjang Paket",
                                invoiceId: invoiceId,
                                paymentId: response.data.link_id,
                                paymentType: 'payment_package',
                                paymentMethod: null,
                                amount: parseFloat(response.data.amount),
                                paymentUrl: "https://" + response.data.link_url,
                                status: "PENDING",
                                userId: getSubscript[i].userId,
                                payload: JSON.stringify({
                                    packageName: getSubscript[i].package.name,
                                    packageId: getSubscript[i].package.id,
                                }),
                                vendorSubcriptionId: getSubscript[i].id
                            });

                            const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT)
                            transports.sendMail({
                                from: `Wiku ID <${process.env.SMTP_USERNAME}>`, // sender address
                                to: getSubscript[i].user.email, // list of receivers
                                subject: 'Perpanjang Paket Anda',
                                context: {
                                    title: `Perpanjang Paket ${getSubscript[i].package.name}`,
                                    text: `Terima kasih telah memilih layanan kami! Kami ingin mengingatkan Anda bahwa paket yang Anda pilih masih menunggu pembayaran untuk melakukan perpanjangan masa aktif paket anda.`,
                                    textBottom: "Untuk menyelesaikan pembayaran dan perpanjangan paket Anda, silakan klik tombol di bawah ini:",
                                    invoiceId: getPaymentList.invoiceId || null,
                                    name: getSubscript[i]?.['user']?.['name'] || null,
                                    harga: new Intl.NumberFormat('id-ID', {
                                        style: 'currency',
                                        currency: 'IDR',
                                        maximumFractionDigits: 0
                                    }).format(getPaymentList.amount),
                                    tanggal: new Intl.DateTimeFormat('id-ID', {
                                        day: 'numeric',
                                        month: 'long',
                                        year: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit'
                                    }).format(getPaymentList.createdAt),
                                    paket: getSubscript[i]?.['package']?.['name'],
                                    status: 'PENDING',
                                    paymentUrl: "https://" + response.data.link_url
                                },
                                template: 'notif_pay_to_users', // html body
                            });
                        }).catch(error => {
                            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
                            console.log(error.response.data)
                        })

                    }
                } catch (error) {
                    throw error
                }
            }

            return res.json({
                success: true,
                data: output
            })
        } else {
            return res.status(403).json({
                success: false,
                message: "Forbidden"
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

// di jalankan setiap 1 menit
export const scheduleBillingMember = async (req, res) => {
    try {
        if (req.query.params === "7h3W0rLd1nY0urH4n") {

            const jamSekarang = [
                DateTime.now().setZone('Asia/Jakarta').toFormat('HH:mm'),
                // DateTime.now().setZone('Asia/Makassar').toFormat('HH:mm'),
                // DateTime.now().setZone('Asia/Jayapura').toFormat('HH:mm'),
                // DateTime.now().setZone('Asia/Pontianak').toFormat('HH:mm'),
            ];

            const billings = await VendorBilling.findAll({
                where: {
                    isActive: true,
                    billingTime: {
                        [Op.in]: jamSekarang
                    },
                },
                attributes: [
                    'id', 'billingDate', 'billingTime',
                    'messageWhatsapp', 'messageEmail',
                    'isEmail', 'isWhatsapp', 'pushNotification',
                    'autoSuspend', 'isActive', 'vendorSmtpId',
                    'vendorId', 'whatsappModuleId', 'numberOfDaySuspend',
                    'messageWhatsappIsolir', 'userId'
                ],
                include: {
                    model: Users,
                    required: true,
                    include: {
                        require: true,
                        model: CompanyInformation,
                        where: {
                            status: 1
                        }
                    }
                }
            });

            for (let i = 0; i < billings.length; i++) {
                const billingData = billings[i].dataValues
                const company = await CompanyInformation.findOne({
                    where: {
                        userId: billingData.userId
                    }
                })

                const subs = await VendorSubscription.findOne({
                    where: {
                        userId: billingData.userId
                    }
                })

                // return res.json(subs)

                const getAllVendor = await Vendor.findAll({
                    where: {
                        companyInformationId: company.id
                    }
                })

                // return res.json(getAllVendor)
                const getMember = await Member.findAll({
                    where: {
                        vendorId: {
                            [Op.in]: getAllVendor.map(item => item.id)
                        },
                        status: 1
                    },
                    include: [
                        {
                            model: HistoryPayment,
                            attributes: ['memberId', 'amount', 'paymentMethod', 'title', 'paymentUrl', 'status', 'monthYear', 'invoiceId', 'referencePayment'],
                            where: {
                                monthYear: DateTime.now().setZone(company.timeZone).toFormat('yyyy-MM'),
                            },
                            limit: 1,
                        },
                        {
                            model: Users,
                            required: true,
                            attributes: ['name', 'email']
                        }
                    ],
                    limit: subs.maxCustomer
                })

                console.log(getMember, 'ini list member')

                const timeZone = company?.['timeZone'] || 'Asia/Jakarta'

                for (let mbr = 0; mbr < getMember.length; mbr++) {
                    let billingDate = getMember[mbr].billingDate || billingData.billingDate
                    const tanggalSekarang = DateTime.now().setZone(timeZone);
                    if (billingDate == tanggalSekarang.toFormat('dd')) {
                        const itemMember = getMember[mbr].dataValues
                        if (itemMember.history_payments.length === 0 && itemMember.status == 1) {
                            const getInvoice = await HistoryPayment.findOne({
                                where: {
                                    memberId: itemMember.id,
                                    monthYear: DateTime.now().minus({ month: 1 }).setZone(company.timeZone).toFormat('yyyy-MM'),
                                    status: {
                                        [Op.not]: 'SUCCESS'
                                    }
                                }
                            })

                            const createInvoice = await HistoryPayment.create({
                                memberId: itemMember.id,
                                userId: itemMember.userId,
                                amount: getInvoice ? parseFloat(getInvoice.amount) + parseFloat(itemMember.price) : itemMember.price,
                                paymentMethod: null,
                                title: `Tagihan bulan ${DateTime.now().setZone(timeZone).toLocaleString({ month: 'long', year: 'numeric' })}`,
                                paymentUrl: null,
                                status: 'PENDING',
                                adminFee: 3000,
                                paymentType: 'payment_subscription',
                                name: itemMember.user.name,
                                description: 'Tagihan Internet ' + itemMember.user.name,
                                vendorId: itemMember.vendorId,
                                monthYear: DateTime.now().setZone(timeZone).toFormat('yyyy-MM'),
                                invoiceId: await generateInvoiceIDCustomer(),
                                referencePayment: getInvoice ? getInvoice.id : null
                            })

                            let totalAmount = parseFloat(itemMember.price)
                            let taxAmount = 0
                            let historyDetail = []
                            if (itemMember.taxable) {
                                let harga = parseFloat(itemMember.price)
                                const getTax = await TaxMasters.findByPk(Number(itemMember.taxMasterId))
                                if (getTax) {
                                    const taxRate = getTax.percentage / 100
                                    if (itemMember.inclusiveTax) {
                                        const dpp = +(harga / (1 + taxRate)).toFixed(2)
                                        taxAmount = +(harga - dpp).toFixed(2)
                                        totalAmount = harga
                                        console.log(taxAmount, 'ini tax amount')
                                    } else {
                                        taxAmount = +(harga * taxRate).toFixed(2)
                                        totalAmount = +(harga + taxAmount).toFixed(2)
                                    }

                                    historyDetail.push({
                                        title: itemMember.inclusiveTax ? `Termasuk PPN (${parseFloat(getTax.percentage)}%)` : `PPN (${parseFloat(getTax.percentage)}%)`,
                                        amount: taxAmount,
                                        description: getTax.description,
                                        inclusiveTax: itemMember.inclusiveTax,
                                        showInvoice: true
                                    })

                                    if (getTax.isBhpUso) {
                                        const taxBhp = harga * (getTax.bhpPercentage / 100)
                                        historyDetail.push({
                                            title: "Utang BHP",
                                            amount: taxBhp,
                                            description: getTax.description,
                                            inclusiveTax: false,
                                            showInvoice: getTax.showBhpUso
                                        })

                                        const taxUso = harga * (getTax.usoPercentage / 100)
                                        historyDetail.push({
                                            title: "Utang USO",
                                            amount: taxUso,
                                            description: getTax.description,
                                            inclusiveTax: false,
                                            showInvoice: getTax.showBhpUso
                                        })

                                    }
                                }
                            }

                            if (historyDetail.length > 0) {
                                let bodyDetail = historyDetail.map(item => {
                                    return { ...item, ...{ historyPaymentId: createInvoice.id } }
                                })
                                await HistoryPaymentDetail.bulkCreate(bodyDetail)
                            }


                            await HistoryPayment.update({
                                totalAmount
                            }, {
                                where: {
                                    id: createInvoice.id
                                }
                            })

                            if (getInvoice) {
                                await HistoryPayment.update({
                                    status: 'CANCEL',
                                }, {
                                    where: {
                                        id: getInvoice.id
                                    }
                                })
                            }

                            itemMember.history_payments = [createInvoice.dataValues]
                        }

                        console.log(itemMember, 'ini itemMember')
                        if (itemMember.history_payments.length > 0 && itemMember.status == 1) {
                            if (itemMember.history_payments[0].status == 'PENDING') {
                                if (itemMember.history_payments.length > 0) {
                                    let idPayment = itemMember.history_payments[0].referencePayment ?
                                        itemMember.history_payments[0].referencePayment?.split(',').map(n => Number(n)) : []
                                    const getHistoryBefor = await HistoryPayment.findAll({
                                        where: {
                                            id: {
                                                [Op.in]: idPayment
                                            }
                                        },
                                        attributes: ['id', 'memberId', 'amount', 'paymentMethod', 'title', 'paymentUrl', 'status', 'monthYear', 'referencePayment'],
                                    })
                                    if (getHistoryBefor.length > 0) {
                                        itemMember.history_payments = [...itemMember.history_payments, ...getHistoryBefor]
                                    }
                                }
                                createJobsBilling({
                                    companyId: company.vendorCode,
                                    billingDate,
                                    itemMember,
                                    billingData
                                })
                            }
                        }
                    }
                }
            }

            return res.json({
                success: true,
            })

        } else {
            return res.status(403).json({
                success: false,
                message: "Forbidden"
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

// di jalankan setiap jam 12:30

export const checkSuspendMemberJob = async (req, res) => {
    console.log(`[${DateTime.now().toFormat('yyyy-MM-dd HH:mm:ss')}] Running checkSuspendMemberJob...`);

    try {
        if (req.query.params == '7h3W0rLd1nY0urH4n') {
            const jamSekarang = DateTime.now().toFormat('HH:mm');

            // Ambil hanya vendor billing yang aktif DAN waktu billingnya sama dengan jam sekarang
            const billings = await VendorBilling.findAll({
                where: {
                    isActive: true,
                    billingTime: jamSekarang,
                },
                attributes: [
                    'id', 'billingDate', 'billingTime',
                    'messageWhatsapp', 'messageEmail',
                    'isEmail', 'isWhatsapp', 'pushNotification',
                    'autoSuspend', 'isActive', 'vendorSmtpId',
                    'vendorId', 'whatsappModuleId', 'numberOfDaySuspend',
                    'messageWhatsappIsolir', 'userId'
                ],
                include: {
                    model: Users
                }
            });

            console.log(billings, 'ini dapat nih')

            for (const billing of billings) {
                const billingData = billing.dataValues;
                const company = await CompanyInformation.findOne({
                    where: {
                        userId: billingData.userId
                    }
                })

                const subs = await VendorSubscription.findOne({
                    where: {
                        userId: billingData.userId
                    }
                })

                const getAllVendor = await Vendor.findAll({
                    where: {
                        companyInformationId: company.id
                    }
                })
                //   return res.json(company)
                const vendor = company;
                const timeZone = vendor.timeZone || 'Asia/Jakarta';

                console.log(`Processing billing vendor: ${vendor.name} (${vendor.id})`);

                // Ambil member aktif yang belum isolir dengan status pembayaran "PENDING"
                const members = await Member.findAll({
                    where: {
                        vendorId: {
                            [Op.in]: getAllVendor.map(item => item.id)
                        },
                        status: 1,
                        autoSuspend: true,
                        isolir: false
                    },
                    include: [
                        {
                            model: HistoryPayment,
                            attributes: [
                                'id', 'memberId', 'amount', 'paymentMethod', 'title',
                                'paymentUrl', 'status', 'monthYear', 'referencePayment', 'invoiceId'
                            ],
                            where: {
                                monthYear: DateTime.now().setZone(timeZone).toFormat('yyyy-MM'),
                                status: 'PENDING'
                            },
                            order: [['createdAt', 'ASC']],
                            limit: 1
                        },
                        {
                            model: Users,
                            required: true,
                            attributes: ['name', 'email']
                        }
                    ],
                    limit: subs?.maxCustomer || 500
                });

                // return res.json(members)

                if (members.length === 0) continue;

                // Proses setiap member secara paralel (batasi agar tidak overload DB)
                await Promise.all(
                    members.map(async (member) => {
                        try {
                            const memberData = member.dataValues;
                            const tanggalSekarang = DateTime.now().setZone(timeZone);
                            const dueDate = Number(memberData.billingDate || billingData.billingDate) + Number(billingData.numberOfDaySuspend);

                            if (
                                padToTwoDigits(dueDate) === tanggalSekarang.toFormat('dd') &&
                                memberData.history_payments.length > 0
                            ) {
                                // Ambil history payment sebelumnya jika ada referencePayment
                                let referenceIds = memberData.history_payments[0]?.referencePayment
                                    ? String(memberData.history_payments[0].referencePayment)?.split(',').map(Number)
                                    : [];

                                if (referenceIds.length > 0) {
                                    const historyBefore = await HistoryPayment.findAll({
                                        where: { id: { [Op.in]: referenceIds } },
                                        attributes: [
                                            'id', 'memberId', 'amount', 'paymentMethod', 'title',
                                            'paymentUrl', 'status', 'monthYear', 'referencePayment'
                                        ],
                                    });

                                    if (historyBefore.length > 0) {
                                        memberData.history_payments.push(...historyBefore);
                                    }
                                }

                                createJobsSuspendMember({
                                    companyId: company.vendorCode,
                                    itemMember: memberData,
                                    billingData
                                });

                                console.log(`Job suspend dibuat untuk member: ${memberData.name}`);
                            }
                        } catch (err) {
                            console.error(`Error memproses member ID ${member.id}:`, err);
                            Sentry.captureException(err);
                        }
                    })
                );
            }

            res.json({
                success: true
            })

            console.log('✅ checkSuspendMemberJob selesai dijalankan.');
        } else {
            return res.status(403).json({
                success: false,
                message: 'Forbidden'
            })
        }

    } catch (error) {
        console.error('❌ Error di checkSuspendMemberJob:', error);
        Sentry.captureException(error);
    }
};


function padToTwoDigits(number) {
    return number < 10 ? '0' + number : number.toString();
}

// di jalankan setiap tanggal 1 jam 1 malam
export const ResetMemberBillings = async (req, res) => {
    try {
        if (req.query.params === "7h3W0rLd1nY0urH4n") {
            const listVendor = await Vendor.findAll({
                where: {
                    status: 1
                },
                attributes: ['id', 'vendorCode', 'name', 'email', 'whatsappNo', 'address', 'userId', 'timeZone'],
                include: [
                    {
                        model: Users,
                        attributes: ['name', 'email'],
                        required: true,
                        include: {
                            model: VendorSubscription,
                            required: true,
                            attributes: ['id', 'startDate', 'endDate', 'status', 'paymentStatus', 'userId'],
                            include: {
                                model: Package,
                                required: true,
                                attributes: ['id', 'name', 'slug', 'price']
                            }
                        }
                    },
                ]
            });

            res.json({
                success: true,
                message: "Successfully",
            })

            for (let i = 0; i < listVendor.length; i++) {
                const item = listVendor[i].dataValues
                const getBilling = await VendorBilling.findOne({
                    where: {
                        vendorId: item.id
                    },
                    raw: true,
                    nest: true,
                    attributes: ['id', 'billingDate', 'billingTime']
                })
                // return res.json(DateTime.now().setZone(item.timaZone).toFormat('dd') === DateTime.fromFormat(getBilling.billingDate ?? '02', 'dd').minus({ days: 5 }).setZone(item.timeZone).toFormat('dd'))
                await new Promise(async (resolve, reject) => {
                    try {
                        let getMember = await Member.findAll({
                            where: {
                                vendorId: item.id,
                                status: 1
                            },
                            include: [
                                {
                                    model: Users,
                                    required: true
                                }
                            ],
                            limit: item.user.vendor_subcription.maxCustomer,
                            raw: true,
                            nest: true
                        })

                        let listMembers = []
                        let listTanggal = ['01', '02', '03', '04', '05']
                        // return res.json(getMember)
                        for (let mbr = 0; mbr < getMember.length; mbr++) {
                            let billingDate = getMember[mbr]['billingDate'] || getBilling.billingDate
                            let cekTanggal = DateTime.fromFormat(billingDate ?? '06', 'dd').minus({ days: 5 }).setZone(item.timeZone).toFormat('dd')
                            if (DateTime.now().setZone(item.timaZone).toFormat('dd') === cekTanggal) {
                                getMember[mbr]['invoiceId'] = await generateInvoiceIDCustomer()
                                const getHistorys = await HistoryPayment.findOne({
                                    where: {
                                        memberId: getMember[mbr].id,
                                        monthYear: DateTime.now().setZone(item.timeZone).toFormat('yyyy-MM')
                                    },
                                    raw: true,
                                    nest: true
                                })
                                // return res.json(getHistorys)
                                let lastPayment = DateTime.now().setZone(item.timeZone).minus({ month: 1 }).toFormat('yyyy-MM')
                                if (listTanggal.includes(cekTanggal)) {
                                    lastPayment = DateTime.now().setZone(item.timeZone).toFormat('yyyy-MM')
                                }
                                if (!getHistorys) {
                                    listMembers.push(getMember[mbr])
                                    const getHistoryBefore = await HistoryPayment.findAll({
                                        where: {
                                            memberId: getMember[mbr].id,
                                            status: {
                                                [Op.in]: ['PENDING', 'CANCEL']
                                            },
                                            monthYear: lastPayment
                                        },
                                        order: [['createdAt', 'DESC']],
                                        raw: true,
                                        nest: true
                                    });

                                    if (getHistoryBefore.length > 0) {
                                        getMember[mbr].price += getHistoryBefore[0].amount
                                    }

                                    let idTrans = getHistoryBefore.map(items => items.id)
                                    await HistoryPayment.update({
                                        status: 'CANCEL',
                                        approveBy: 'system',
                                        paymentType: 'payment_subscription'
                                    }, {
                                        where: {
                                            id: {
                                                [Op.in]: idTrans
                                            }
                                        }
                                    })
                                    getMember[mbr]['referencePayment'] = idTrans.length > 0 ? idTrans.toString() : null
                                }
                            }
                        }

                        const cekRekening = await RekeningVendor.findOne({
                            where: {
                                userId: item.userId
                            }
                        })

                        let adminFee = 3000
                        if (cekRekening && cekRekening?.['vendorPaymentType'] != 'default') {
                            adminFee = cekRekening.customerAdminFee
                        }

                        let monthInvoice = DateTime.now().setZone(item.timeZone).toFormat('yyyy-MM')
                        if (listTanggal.includes(cekTanggal)) {
                            monthInvoice = DateTime.now().setZone(item.timeZone).plus({ month: 1 }).toFormat('yyyy-MM')
                        }
                        // return res.json(listMembers)
                        await HistoryPayment.bulkCreate(listMembers.map((mbr) => {
                            return {
                                invoiceId: mbr.invoiceId,
                                paymentId: null,
                                paymentMethod: null,
                                title: `Tagihan bulan ${DateTime.now().setZone(item.timeZone).toLocaleString({ month: 'long', year: 'numeric' })}`,
                                name: mbr.user.name,
                                paymentType: 'payment_subscription',
                                amount: mbr.price,
                                adminFee: adminFee,
                                description: 'Tagihan Internet ' + mbr.user.name,
                                status: 'PENDING',
                                monthYear: monthInvoice,
                                referencePayment: mbr.referencePayment,
                                memberId: mbr.id
                            }
                        }))

                        resolve({
                            success: true
                        })
                    } catch (error) {
                        console.log(error)
                        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
                        reject(error)
                    }
                })

            }
        } else {
            return res.status(403).json({
                success: false,
                message: "Forbidden"
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const backupDatabase = (req, res) => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backupFileName = `../../backup_database/backup-${timestamp}.sql`;
    const backupFilePath = path.join(dirname, backupFileName);
    // return res.json(backupFilePath)
    try {
        if (req.query.params === "7h3W0rLd1nY0urH4n") {
            const command = `${process.env.BACKUP_PATH} -u root -p${process.env.DATABASE_PASSWORD} ${process.env.DATABASE_NAME} > ${backupFilePath}`;
            exec(command, async (error, stdout, stderr) => {
                if (error) {
                    console.error("Backup failed:", error.message);
                    return;
                }
                if (stderr) console.warn("Warning:", stderr);
                await sendBackupEmail(backupFilePath)
                await deleteBackupFile(backupFilePath)
            });
            return res.json({
                success: true
            })
        } else {
            return res.status(403).json({
                success: false,
                message: "Forbidden"
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
};

async function sendBackupEmail(backupFilePath) {
    return new Promise((resolve, reject) => {
        const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: process.env.SMTP_PORT,
            secure: process.env.SMTP_SECURITY === 'tls', // true for port 465, false for other ports
            auth: {
                user: process.env.SMTP_USERNAME,
                pass: process.env.SMTP_PASSWORD,
            },
        });

        const mailOptions = {
            from: `Wiku ID <${process.env.SMTP_USERNAME}>`, // sender address
            to: 'adeabdurahman7@gmail.com',
            subject: 'Backup MySQL',
            text: `Berikut adalah file backup ${process.env.NODE_ENV} MySQL Wiku ID. ${new Intl.DateTimeFormat('id-ID', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            }).format(new Date())}`,
            attachments: [
                {
                    filename: path.basename(backupFilePath),
                    path: backupFilePath
                }
            ]
        };

        // Mengirim email
        transporter.sendMail(mailOptions, (error, info) => {
            if (error) {
                reject(`Error sending email: ${error}`);
            } else {
                resolve(info.response);
            }
        });
    });
}

async function deleteBackupFile(backupFilePath) {
    return new Promise((resolve, reject) => {
        fs.unlink(backupFilePath, (err) => {
            if (err) {
                reject(`Error deleting backup file: ${err}`);
            } else {
                resolve('Backup file deleted');
            }
        });
    });
}


export const checkDeviceFonnte = async (req, res) => {
    try {
        if (req.query.params === "7h3W0rLd1nY0urH4n") {
            const getDevice = await WhatsappModule.findAll({
                where: {
                    deviceType: 'fonnte'
                },
                raw: true,
                nest: true
            })
            // return res.json(getDevice)
            for (let i = 0; i < getDevice.length; i++) {
                const item = getDevice[i];
                if (item) {
                    const getAPiFonntee = await axios({
                        method: 'POST',
                        url: 'https://api.fonnte.com/device',
                        headers: new Headers({
                            Authorization: item.token,
                        })
                    })
                    if (getAPiFonntee.data.status) {
                        await WhatsappModule.update({
                            status: getAPiFonntee.data.device_status == 'connect' ? 1 : 0
                        }, {
                            where: {
                                id: item.id
                            }
                        })
                    } else {
                        await WhatsappModule.update({
                            status: 0
                        }, {
                            where: {
                                id: item.id
                            }
                        })
                    }
                }
            }

            return res.json({
                success: true
            })
        } else {
            return res.status(403).json({
                success: false,
                message: "Forbidden"
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}