import { getSuspendMemberQueue } from "../helper/job/JobsSuspendMember.js";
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
        return;
    }
    queues.process(async (job) => {
        const { itemMember, billingData } = job.data

        try {
            // ===============================
            // 1. VALIDATION BASIC
            // ===============================
            if (!itemMember || !billingData) {
                console.log('Invalid job payload')
                return
            }

            if (!itemMember.history_payments || itemMember.history_payments.length === 0) {
                console.log(`No history payment for member ${itemMember.id}, skip isolate`)
                return
            }

            // ===============================
            // 2. GET COMPANY
            // ===============================
            const company = await CompanyInformation.findOne({
                where: { userId: billingData.userId }
            })

            // ===============================
            // 3. GET VENDOR + MIKROTIK
            // ===============================
            const getVendor = await Vendor.findOne({
                where: { id: itemMember.vendorId },
                include: { model: VendorMikrotik }
            })

            if (!getVendor || !getVendor.vendor_mikrotik) {
                throw new Error(`Vendor Mikrotik config not found for vendorId ${itemMember.vendorId}`)
            }

            // ===============================
            // 4. INIT MIKROTIK CLIENT
            // ===============================
            const clientMikrotik = new RouterOSAPI({
                host: decryptData(getVendor.vendor_mikrotik.host),
                port: decryptData(getVendor.vendor_mikrotik.port),
                user: decryptData(getVendor.vendor_mikrotik.username),
                password: decryptData(getVendor.vendor_mikrotik.password),
                logging: false
            })

            // ===============================
            // 5. GET WHATSAPP DEVICE (OPTIONAL)
            // ===============================
            let getDevice = null
            if (billingData.whatsappModuleId) {
                getDevice = await WhatsappModule.findByPk(billingData.whatsappModuleId)
            }

            // ===============================
            // 6. BUILD BILLING PERIOD (ANTI LOOP)
            // ===============================
            const rawDates = new Set()
            let refId = itemMember.history_payments[0].referencePayment
            rawDates.add(itemMember.history_payments[0].monthYear)

            const visited = new Set()
            for (let i = 0; i < 20 && refId; i++) {
                if (visited.has(refId)) break
                visited.add(refId)

                const ref = await HistoryPayment.findOne({
                    where: { id: refId },
                    attributes: ['monthYear', 'referencePayment', 'status'],
                    raw: true
                })

                if (!ref || ref.status === 'SUCCESS') break

                rawDates.add(ref.monthYear)
                refId = ref.referencePayment
            }

            const listTanggal = [...rawDates]
                .sort()
                .map(m =>
                    DateTime
                        .fromISO(m)
                        .setLocale('id')
                        .setZone(getVendor.timeZone)
                        .toFormat('MMMM yyyy')
                )

            // ===============================
            // 7. BUILD REPLACEMENTS
            // ===============================
            const replacements = {
                nama_pelanggan: itemMember.user?.name || '-',
                billing_date: billingData.billingDate,
                id_pelanggan: itemMember.customerCode,
                jumlah_tagihan: new Intl.NumberFormat('id-ID', {
                    style: 'currency',
                    currency: 'IDR',
                    maximumFractionDigits: 0
                }).format(itemMember.history_payments[0].amount),
                tanggal_tagihan: listTanggal.join(', '),
                payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${itemMember.history_payments[0].invoiceId}`,
                contact: company?.email || '-'
            }

            // ===============================
            // 8. ISOLATE PROCESS
            // ===============================
            let isolateSuccess = false

            if (itemMember.autoSuspend && billingData.autoSuspend) {
                try {
                    console.log(`Isolating member ${itemMember.id} (${itemMember.memberType})`)

                    await Promise.race([
                        clientMikrotik.connect(),
                        new Promise((_, reject) =>
                            setTimeout(() => reject(new Error('Mikrotik connection timeout')), 10000)
                        )
                    ])

                    await isolateCustomer({
                        clientMikrotik,
                        getMember: itemMember,
                        connectionType: itemMember.memberType,
                        redirectUrl: 'wiku.my.id/isolir',
                        isolir: true,
                        isDisabled: false
                    })

                    isolateSuccess = true
                    await clientMikrotik.close()
                } catch (error) {
                    Sentry.captureException(error)
                    console.error('Isolate failed:', error.message)
                }

                // Update DB hanya jika isolate sukses
                if (isolateSuccess) {
                    await Member.update(
                        { isolir: true },
                        { where: { id: itemMember.id } }
                    )
                }
            }

            // ===============================
            // 9. EMAIL NOTIFICATION
            // ===============================
            if (billingData.isEmail && itemMember.autoSuspend && billingData.autoSuspend) {
                try {
                    const smtpData = await VendorSmtp.findOne({
                        where: { id: billingData.vendorSmtpId },
                        raw: true
                    })

                    if (smtpData && itemMember.user?.email) {
                        const transports = transporter(
                            smtpData.host,
                            smtpData.email,
                            smtpData.password,
                            smtpData.port
                        )

                        await transports.sendMail({
                            from: `${getVendor.name} <${smtpData.email}>`,
                            to: itemMember.user.email,
                            subject: '[Penting] Layanan WiFi Anda Telah Diisolir',
                            context: {
                                vendorLogo: getVendor.vendorLogo ?? `https://wiku.my.id/img/wiku.png`,
                                content: `...` // (isi HTML kamu tetap)
                            },
                            template: 'reminder_member'
                        })
                    }
                } catch (err) {
                    Sentry.captureException(err)
                }
            }

            // ===============================
            // 10. WHATSAPP NOTIFICATION
            // ===============================
            if (billingData.isWhatsapp && getDevice && getDevice.status === 1 && itemMember.whatsappNo) {
                let dataMessage = billingData.messageWhatsappIsolir || ''

                dataMessage = dataMessage.replace(/\[([^\]]+)\]/g, (match, key) => {
                    return replacements[key] || match
                })

                if (dataMessage && dataMessage !== 'null') {
                    const target = [{
                        number: itemMember.whatsappNo.toString(),
                        message: dataMessage
                    }]

                    await WhatsappClient.sendMessage(target, getDevice.token)
                }
            }

            // ===============================
            // 11. REMINDER (NON ISOLATE)
            // ===============================
            if (!billingData.autoSuspend && billingData.isWhatsapp && getDevice && getDevice.status === 1 && itemMember.whatsappNo) {
                const reminderMessage = `Halo ${replacements.nama_pelanggan},

Kami ingin mengingatkan bahwa pembayaran layanan internet Anda telah jatuh tempo. 
Mohon segera melakukan pembayaran agar layanan tidak terganggu:

📅 Periode Tagihan: ${replacements.tanggal_tagihan}
💻 ID Pelanggan: ${replacements.id_pelanggan}
💵 Jumlah Tagihan: ${replacements.jumlah_tagihan}

Jika sudah melakukan pembayaran, abaikan pesan ini.

Terima kasih telah menggunakan layanan internet kami! 🙏

Salam hangat,
*${company?.name || '-'}*`

                const target = [{
                    number: itemMember.whatsappNo.toString(),
                    message: reminderMessage
                }]

                await WhatsappClient.sendMessage(target, getDevice.token)
            }

            await Member.update({
                isolir: true,
            }, {
                where: {
                    id: itemMember.id
                }
            })

        } catch (error) {
            Sentry.captureException(error)
            console.error('Queue process error:', error)
        }
    })


    starterWorkerList.add(companyId)
}