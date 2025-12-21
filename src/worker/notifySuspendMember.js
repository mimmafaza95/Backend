import {  getSuspendMemberQueue } from "../helper/job/JobsSuspendMember.js";
import WhatsappClient from "../helper/WhatsapClient.js";
import dotenv from "dotenv"
import { DateTime } from "luxon";
import VendorSmtp from "../models/VendorSmtp.js";
import { transporter } from "../config/Mailer.js";
import WhatsappModule from "../models/WhatsappModule.js";
import { RouterOSAPI } from 'node-routeros';
import { decryptData, isolateCustomer } from "../helper/HelperAll.js";
import Member from "../models/Member.js";
import HistoryPayment from "../models/HistoryPayment.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Vendor from "../models/Vendor.js";
import * as Sentry from "@sentry/node";

dotenv.config();
const starterWorkerList = new Set();

export const startSuspendMember = (companyId) => {
    const queues = getSuspendMemberQueue(companyId)
    if (starterWorkerList.has(companyId)) {
        return; // ⬅️ SKIP
    }
    queues.process(async (job) => {
        let { itemMember, billingData } = job.data
    
        const company = await CompanyInformation.findOne({
            where : {
                userId : billingData.userId
            }
        })
    
        const getVendor = await Vendor.findOne({
            where : {
                id : itemMember.vendorId
            },
            include : {
                model : VendorMikrotik
            }
        })
    
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getVendor.vendor_mikrotik.host),
            port: decryptData(getVendor.vendor_mikrotik.port),
            user: decryptData(getVendor.vendor_mikrotik.username),
            password: decryptData(getVendor.vendor_mikrotik.password),
            logging: true
        });
    
        const getDevice = await WhatsappModule.findByPk(billingData.whatsappModuleId)
        const rawDates = new Set();
        let refId = itemMember.history_payments[0].referencePayment;
        rawDates.add(itemMember.history_payments[0].monthYear);
        for (let i = 0; i < 20 && refId; i++) {
            const ref = await HistoryPayment.findOne({
                where: { id: refId },
                attributes: ['monthYear', 'referencePayment', 'status'],
                raw: true,
                nest: true,
            });
            if (!ref || ref.status === 'SUCCESS') break;
            rawDates.add(ref.monthYear);
            refId = ref.referencePayment;
        }
    
        let listTanggal = [...rawDates]
            .sort()
            .map(m => DateTime.fromISO(m).setLocale('id').setZone(getVendor.timeZone).toFormat('MMMM yyyy'));
    
        var replacements = {
            nama_pelanggan: itemMember.user.name,
            billing_date: billingData.billingDate,
            id_pelanggan: itemMember.customerCode,
            jumlah_tagihan: new Intl.NumberFormat('id-ID', {
                style: 'currency',
                currency: 'IDR',
                maximumFractionDigits: 0
            }).format(itemMember.history_payments[0].amount),
            tanggal_tagihan: listTanggal.join(', '),
            payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${itemMember.history_payments[0].invoiceId}`,
            contact: company.email
        };
    
        if (itemMember.autoSuspend && billingData.autoSuspend) {
            if (billingData.isEmail) {
                const smtpData = await VendorSmtp.findOne({
                    where: {
                        id: billingData.vendorSmtpId,
                    },
                    raw: true,
                    nest: true
                })
    
                const transports = transporter(smtpData.host, smtpData.email, smtpData.password, smtpData.port)
                transports.sendMail({
                    from: `${getVendor.name} <${smtpData.email}>`, // sender address
                    to: itemMember.user.email, // list of receivers
                    subject: '[Penting] Layanan WiFi Anda Telah Diisolir',
                    context: {
                        vendorLogo: getVendor.vendorLogo ?? `https://wiku.my.id/img/wiku.png`,
                        content: `<div style="font-family: Arial, sans-serif;">
            <p style="text-align: center; line-height: 1;"><span style="color: #333333; background-color: #ffffff; font-size: 10pt;">Layanan Internet ${getVendor.name}</span></p>
            <p style="line-height: 1; text-align: left;"><span style="background-color: #ffffff; color: #333333;">Kepada Yth, </span><strong>${replacements.nama_pelanggan}</strong></p>
            <p style="margin: 0px 0px 10px; color: #333333; background-color: #ffffff;">Kami ingin menginformasikan bahwa layanan internet Anda telah diisolir karena belum adanya pembayaran tagihan berikut adalah rincian tagihan anda:</p>
            <ul style="list-style-type: none; padding: 0; font-size: 14px;">
            <li style="line-height: 1.5;"><strong>Nama Pelanggan:</strong> ${replacements.nama_pelanggan}</li>
            <li style="line-height: 1.5;"><strong>ID Pelanggan:</strong> ${replacements.id_pelanggan}</li>
            <li style="line-height: 1.5;"><strong>Jumlah Tagihan:</strong> ${replacements.jumlah_tagihan}</li>
            <li style="line-height: 1.5;"><strong>Periode Tagihan:</strong> ${replacements.tanggal_tagihan}</li>
            </ul>
            <p style="font-size: 14px;">Pembayaran dapat dilakukan melalui link di bawah ini</p>
            <a href="${replacements.payment_link}">Bayar Sekarang</a>
            <p style="font-size: 14px;">Jika Anda sudah melakukan pembayaran, abaikan pesan ini.</p>
            <p style="font-size: 14px;">Terima kasih atas kepercayaan Anda menggunakan layanan kami.</p>
            <p style="font-size: 14px;">Salam hangat,<br /><strong>${getVendor.name}</strong><br /><em>${getVendor.email}</em></p>
            </div>`
                    },
                    template: 'reminder_member', // html body
                });
            }
    
            if (billingData.isWhatsapp && billingData.whatsappModuleId) {
                let dataMessage = `${billingData.messageWhatsappIsolir}`
                dataMessage = dataMessage.replace(/\[([^\]]+)\]/g, function (match, key) {
                    return replacements[key] || match;
                });
    
                if (getDevice.status == 1 && dataMessage && dataMessage != 'null' && dataMessage != null) {
                    let target = [
                        {
                            number: itemMember.whatsappNo?.toString(),
                            message: dataMessage
                        }
                    ]
                    await WhatsappClient.sendMessage(target, getDevice.token)
                }
            }
    
            try {
                await clientMikrotik.connect()
                await isolateCustomer({
                    clientMikrotik: clientMikrotik,
                    getMember: itemMember,
                    connectionType: itemMember.memberType,
                    redirectUrl: 'wiku.my.id/isolir',
                    isolir: true,
                    isDisabled : false
                });
                await clientMikrotik.close()
            } catch (error) {
                Sentry.captureException(error)
                console.log(error)
            }
    
            await Member.update({
                isolir: true
            }, {
                where: {
                    id: itemMember.id
                }
            })
    
        } 
        
        else {
            if (billingData.isWhatsapp && billingData.whatsappModuleId) {
                let dataMessage = `Halo ${replacements.nama_pelanggan},
    
    Kami ingin mengingatkan bahwa pembayaran layanan internet Anda telah jatuh tempo. 
    Mohon segera melakukan pembayaran agar layanan tidak terganggu:
    
    📅 Periode Tagihan: ${replacements.tanggal_tagihan}
    💻 ID Pelanggan: ${replacements.id_pelanggan}
    💵 Jumlah Tagihan: ${replacements.jumlah_tagihan}
    
    Jika sudah melakukan pembayaran, abaikan pesan ini.
    
    Terima kasih telah menggunakan layanan internet kami! 🙏
    
    Salam hangat,
    *${company.name}*`;
    
                if (getDevice.status == 1) {
                    let target = [
                        {
                            number: itemMember.whatsappNo?.toString(),
                            message: dataMessage
                        }
                    ]
                    await WhatsappClient.sendMessage(target, getDevice.token)
                }
            }
        }
    })

    starterWorkerList.add(companyId)
}