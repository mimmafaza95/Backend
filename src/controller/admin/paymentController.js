import * as Sentry from "@sentry/node"
import HistoryPayment from "../../models/HistoryPayment.js"
import RekeningVendor from "../../models/RekeningVendor.js"
import { transporter } from "../../config/Mailer.js"
import dotenv from "dotenv"
import Users from "../../models/Users.js"
import LogActivity from "../../models/LogActivity.js"
import { createJournalData, sendNotification } from "../../helper/HelperAll.js"
import { sendNotifUser } from "../../helper/WebPush.js"
dotenv.config()


export const requesetWithdraw = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = null,
            status = ''
        } = req.query

        let whereCondition = {
            paymentType: 'withdraw'
        }
        if (search) {
            whereCondition = {
                paymentType: 'withdraw',
                [Op.or]: {
                    title: {
                        [Op.like]: `%${search}%`
                    },
                    name: {
                        [Op.like]: `%${search}%`
                    },
                    invoiceId: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        if (status) {
            whereCondition['status'] = status
        }

        const history = await HistoryPayment.findAndCountAll({
            where: whereCondition,
            order: [['createdAt', 'DESC']],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize)
        })

        for (let i = 0; i < history.rows.length; i++) {
            const item = history.rows[i];
            const getRekening = await RekeningVendor.findOne({
                where: {
                    userId: item.userId
                }
            })

            if (getRekening) {
                item.dataValues['rekening'] = getRekening
            }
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


export const approveRequest = async (req, res) => {
    const historyId = req.params.id
    try {
        const getHistory = await HistoryPayment.findByPk(historyId)
        if (getHistory) {
            await createJournalData(getHistory, getHistory.vendorId, 'WD', '101', '105', 'out')
            const getUser = await Users.findByPk(getHistory.userId)
            if (getUser) {
                const transports = transporter(process.env.SMTP_HOST, process.env.SMTP_USERNAME, process.env.SMTP_PASSWORD, process.env.SMTP_PORT)
                transports.sendMail({
                    from: `Wiku ID <${process.env.SMTP_USERNAME}>`, // sender address
                    to: getUser.email, // list of receivers
                    subject: 'Penarikan Dana Berhasil',
                    context: {
                        vendorLogo: `https://wiku.my.id/img/logo/icon.png`,
                        content: `<div style="font-family: Arial, sans-serif;">
                        <p style="line-height: 1; text-align: left;"><span style="background-color: #ffffff; color: #333333;">Halo </span><strong>${getUser.name}</strong>,</p>
                        <p style="margin: 0px 0px 10px; color: #333333; background-color: #ffffff;">Kami ingin menginformasikan bahwa penarikan dana dari akun Anda telah berhasil diproses. Berikut adalah detail transaksi Anda:</p>
                        <ul style="list-style-type: none; padding: 0; font-size: 14px;">
                        <li style="line-height: 1.5;"><strong>Invoice ID:</strong> ${getHistory.invoiceId}</li>
                        <li style="line-height: 1.5;"><strong>Nama:</strong> ${getUser.name}</li>
                        <li style="line-height: 1.5;"><strong>Jumlah Penarikan:</strong> ${new Intl.NumberFormat('id-ID', {
                            style: 'currency',
                            currency: 'IDR',
                            maximumFractionDigits: 0
                        }).format(getHistory.amount)}</li>
                        <li style="line-height: 1.5;"><strong>Biaya Layanan:</strong> ${new Intl.NumberFormat('id-ID', {
                            style: 'currency',
                            currency: 'IDR',
                            maximumFractionDigits: 0
                        }).format(getHistory.adminFee)}</li>
                        <li style="line-height: 1.5;"><strong>Metode Penarikan:</strong> Bank Transfer</li>
                        </ul>
                        <p style="font-size: 14px;">Dana Anda sedang dalam perjalanan dan diperkirakan akan masuk ke rekening anda dalam waktu 2 hari.</p>
                        <p style="font-size: 14px;">Jika Anda tidak melakukan penarikan ini atau memiliki pertanyaan lain, jangan ragu untuk menghubungi tim dukungan kami.</p>
                        <p style="font-size: 14px;">Terima kasih atas kepercayaan Anda menggunakan layanan kami.</p>
                        <p style="font-size: 14px;">Salam hangat,<br /><strong>Team Wiku ID</strong><br /></p>
                        </div>`
                    },
                    template: 'reminder_member', // html body
                });
                
                await sendNotification({
                    title: "Penarikan Dana Berhasil",
                    description: `Penarikan dana dari akun Anda dengan invoice ${getHistory.invoiceId} telah berhasil diproses`,
                    slug: 'withdraw',
                    payload: JSON.stringify({
                        invoiceId: getHistory.invoiceId,
                        amount: getHistory.amount,
                    }),
                    route: '/vendor/withdraw/' + getHistory.invoiceId,
                    userId: getUser.id
                });

                await LogActivity.create({
                    title: `<span>Penarikan Dana Berhasil</span>`,
                    message: `Penarikan dana dari akun Anda dengan invoice ${getHistory.invoiceId} telah berhasil diproses`,
                    method: 'GET',
                    payload: JSON.stringify({
                        invoiceId: getHistory.invoiceId,
                        amount: getHistory.amount,
                    }),
                    icon: 'pi pi-wallet',
                    severity: 'success',
                    action: 'withdraw',
                    userId: getUser.id
                })

                const message = {
                    icon: 'success',
                    title: `Penarikan Dana Berhasil`,
                    message: `${getHistory.invoiceId} Berhasil di proses.`,
                    type: 'notif',
                    isStore: true,
                    store: ['vendor/getLogActivity', 'checkAuth', 'vendor/getHistoryPayment', 'vendor/getSummaryData'],
                };

                sendNotifUser([getUser.id ,1], message)
                
                await HistoryPayment.update({
                    status: 'SUCCESS'
                }, {
                    where: {
                        id: historyId
                    }
                })
            }


            return res.json({
                success: true,
                message: 'Permintaan berhasil di terima'
            })
        } else {
            return res.json({
                success: false,
                message: 'Transaksi tidak di temukan'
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