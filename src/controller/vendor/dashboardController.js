import * as Sentry from "@sentry/node"
import Vendor from "../../models/Vendor.js"
import Member from "../../models/Member.js"
import HistoryPayment from "../../models/HistoryPayment.js"
import { DateTime } from "luxon"
import LogActivity from "../../models/LogActivity.js"
import { col, fn, Op, Sequelize } from "sequelize"
import RekeningVendor from "../../models/RekeningVendor.js"
import { decryptData, generateInvoiceVendor } from "../../helper/HelperAll.js"
import WhatsappModule from "../../models/WhatsappModule.js"
import Users from "../../models/Users.js"
import VendorMikrotik from "../../models/VendorMikrotik.js"
import { RouterOSAPI } from 'node-routeros';
import { sendNotifUser } from "../../helper/WebPush.js"
import { updateResourceMikrotik } from "../../services/polling/mikrotikUser.js"

export const getBalanceSummary = async (req, res) => {
    try {
        const mikrotikId = req.query.mikrotikId
        let whereVendor = {
            userId: req.userId
        }


        if (mikrotikId && mikrotikId != '0' && mikrotikId != 0) {
            whereVendor = {
                vendorMikrotikId: Number(mikrotikId)
            }
        }

        // return res.json(whereMikrotik)
        const getBalance = await Vendor.findAll({
            where: whereVendor,
            attributes: ['balance', 'id']
        })

        let balanceShow = true

        let countMember = await Member.count({
            include: {
                model: Vendor,
                where: whereVendor,
                required: true
            }
        })

        let whereSuccess = {
            monthYear: DateTime.now().setZone('Asia/Jakarta').toFormat('yyyy-MM'),
            status: 'SUCCESS',
            vendorId: {
                [Op.in]: getBalance.map(item => item.id)
            }
        }

        let income = await HistoryPayment.sum('amount', { where: { ...whereSuccess, ...{ status: 'SUCCESS' } } })

        let countIncome = await HistoryPayment.count({ where: { ...whereSuccess, ...{ status: 'SUCCESS' } } })

        let receivable = await HistoryPayment.sum('amount', {
            where: {
                ...whereSuccess, ...{
                    status: {
                        [Op.not]: 'SUCCESS'
                    }
                }
            }
        })

        let countReceivable = await HistoryPayment.count({
            where: {
                ...whereSuccess, ...{
                    status: {
                        [Op.not]: 'SUCCESS'
                    }
                }
            }
        })

        let whereSales = {
            where: {
                status: 'SUCCESS',
                paymentType: {
                    [Op.in]: ['purchase_voucher_generator', 'generate_voucher_reseller', 'purchase_voucher']
                },
                [Op.and]: [
                    Sequelize.where(fn('MONTH', col('createdAt')), new Date().getMonth() + 1)
                ],
                vendorId: {
                    [Op.in]: getBalance.map(item => item.id)
                }
            }
        }

        let voucherSales = await HistoryPayment.findOne({
            attributes: [
                [Sequelize.fn('SUM', Sequelize.literal('amount - adminFee')), 'totalSales']
            ],
            ...whereSales,
            raw: true
        })

        let countVoucherSales = await HistoryPayment.count(whereSales)

        let type = 'nothing'
        let percentage = 0
        let lastMonthIncome = await HistoryPayment.sum('amount', {
            where: {
                monthYear: DateTime.now().minus({ months: 1 }).setZone('Asia/Jakarta').toFormat('yyyy-MM'),
                status: 'SUCCESS',
                vendorId: {
                    [Op.in]: getBalance.map(item => item.id)
                }
            },
        })

        if (lastMonthIncome) {
            if (income > lastMonthIncome) {
                type = 'up'
            } else {
                type = 'down'
            }
            percentage = ((income - lastMonthIncome) / lastMonthIncome) * 100
        }

        return res.json({
            success: true,
            data: {
                balanceShow,
                balance: getBalance.reduce((sum, h) => sum + (h.balance || 0), 0),
                totalMember: countMember,
                income: {
                    type: type,
                    percentage: percentage,
                    now: income,
                },
                receivable: receivable || 0,
                countIncome: countIncome || 0,
                countReceivable: countReceivable || 0,
                voucherSales: voucherSales?.['totalSales'] || 0,
                countVoucherSales: countVoucherSales || 0
            }
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(401).json({
            success: false,
            message: error.toString()
        })
    }
}



export const ActivityList = async (req, res) => {
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
        } = req.query

        let whereCondition = {
            userId: req['userChildId'] ? req.userChildId : req.userId
        }

        if (search) {
            whereCondition = {
                userId: req.userId,
                [Op.or]: {
                    title: {
                        [Op.like]: `%${search}%`
                    }
                }
            }
        }

        const activitys = await LogActivity.findAndCountAll({
            where: whereCondition,
            order: [['createdAt', 'DESC']],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
        })

        return res.json({
            success: true,
            data: activitys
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

export const requestWithdraw = async (req, res) => {
    try {
        let { amount, mikrotikId } = req.body

        const getVendor = await Vendor.findOne({
            where: {
                vendorMikrotikId: Number(mikrotikId)
            }
        })
        if (!amount) {
            return res.json({
                success: false,
                message: "Nominal wajib di isi"
            })
        }

        if (amount < 10000) {
            return res.json({
                success: false,
                message: "Nominal tidak boleh kurang dari Rp 10.000"
            })
        }

        const rekening = await Vendor.findOne({
            include: {
                model: Users
            },
            where: {
                id: getVendor.id
            }
        })

        const getUser = await Users.findOne({
            where: {
                id: req.userId
            },
            raw: true,
            nest: true
        })

        if (amount > rekening.balance) {
            return res.json({
                success: false,
                message: "Nominal tidak boleh lebih dari nilai saldo anda"
            })
        }

        if (rekening) {
            const invoiceId = generateInvoiceVendor()

            await Vendor.update({
                balance: rekening.balance - amount
            }, {
                where: {
                    id: getVendor.id
                }
            })

            const createHistory = await HistoryPayment.create({
                invoiceId: invoiceId,
                title: "Penarikan Dana",
                name: getUser.name,
                status: 'PENDING',
                paymentType: 'withdraw',
                paymentMethod: "Transfer",
                amount: amount,
                totalAmount: amount,
                vendorId: getVendor.id,
                adminFee: 0,
                userId: req.userId
            })

            const message = {
                icon: 'success',
                title: `Request Penarikan Dana`,
                message: `${rekening.user.name} Meminta penarikan dana.`,
                type: 'notif',
                isStore: false,
                store: [],
            };

            await sendNotifUser([1], message)

            return res.json({
                success: true,
                message: "Permintaan berhasil di kirim",
                data: createHistory
            })

        } else {
            return res.json({
                success: false,
                message: "Rekening belum di tambahkan"
            })
        }
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error?.['response'] ? error.response.data : error.toString()
        })
    }
}


export const historyWithdraw = async (req, res) => {
    const {
        search = '',
        page = 1,
        pageSize = 10,
        sortKey = 'createdAt',
        sortOrder = 'DESC',
        status = '',
    } = req.query
    try {

        let whereCondition = {
            userId: req.userId,
            paymentType: 'withdraw'
        }

        if (search) {
            whereCondition = {
                userId: req.userId,
                paymentType: 'withdraw',
                [Op.or]: {
                    invoiceId: {
                        [Op.like]: `%${search}%`
                    },
                    title: {
                        [Op.like]: `%${search}%`
                    },
                    paymentMethod: {
                        [Op.like]: `%${search}%`
                    },
                    amount: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        if (status) {
            whereCondition['status'] = status
        }

        const getHistory = await HistoryPayment.findAndCountAll({
            where: whereCondition,
            order: [[sortKey, sortOrder]],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize)
        })

        return res.json({
            success: true,
            data: getHistory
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


export const withdrawHistoryDetail = async (req, res) => {
    try {
        const historyId = req.params.id

        const hisotry = await HistoryPayment.findOne({
            where: {
                invoiceId: historyId,
                paymentType: 'withdraw'
            }
        })

        return res.json({
            success: true,
            data: hisotry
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


export const getDiagram = async (req, res) => {
    try {
        const { searchYear = null } = req.query
        const mikrotikId = req.query.mikrotikId

        let whereVendor = {
            userId: req.userId
        }

        if (Number(mikrotikId) && Number(mikrotikId) != 0) {
            whereVendor['vendorMikrotikId'] = mikrotikId
        }

        let getVendor = await Vendor.findAll({
            where: whereVendor,
            attributes: ['id'],
            raw: true,
            nest: true
        })

        let year = new Date().getFullYear()
        if (searchYear) {
            year = searchYear
        }

        let whereVendorId = {
            vendorId: {
                [Op.in]: getVendor.map(item => item.id)
            }
        }

        const history = await HistoryPayment.findAll({
            where: {
                status: 'SUCCESS',
                paymentType: 'payment_subscription',
                monthYear: {
                    [Op.like]: `%${year}-%`
                }
            },
            attributes: ['amount', 'monthYear', 'adminFee'],
            include: [
                {
                    model: Member,
                    where: whereVendorId,
                    required: true,
                    attributes: []
                }
            ],
            raw: true,
            nest: true
        })

        const historyPurchaseVoucher = await HistoryPayment.findAll({
            where: {
                status: 'SUCCESS',
                paymentType: {
                    [Op.in]: ['purchase_voucher_generator', 'generate_voucher_reseller']
                },
                [Op.and]: [
                    Sequelize.where(fn('YEAR', col('createdAt')), year)
                ],
                vendorId: {
                    [Op.in]: getVendor.map(item => item.id)
                }
            },
            attributes: ['amount', 'createdAt', 'adminFee'],
            raw: true,
            nest: true
        })

        const historyPurchaseVouchers = await HistoryPayment.findAll({
            where: {
                status: 'SUCCESS',
                paymentType: {
                    [Op.in]: ['purchase_voucher']
                },
                [Op.and]: [
                    Sequelize.where(fn('YEAR', col('createdAt')), year)
                ],
                vendorId: {
                    [Op.in]: getVendor.map(item => item.id)
                }
            },
            attributes: ['amount', 'createdAt', 'adminFee'],
            raw: true,
            nest: true
        })

        const getDeivceExpired = await WhatsappModule.count({
            where: {
                userId: req.userId,
                deviceType: 'wiku',
                status: 0
            }
        })

        let dataBulan = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        let dataBulanVoucher = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        for (let i = 0; i < history.length; i++) {
            let replaceYear = history[i].monthYear.replace(`${year}-`, '')
            dataBulan[Number(replaceYear) - 1] += history[i].amount
        }

        for (let i = 0; i < historyPurchaseVoucher.length; i++) {
            let getMonths = new Date(historyPurchaseVoucher[i].createdAt).getMonth()
            dataBulanVoucher[getMonths] += parseFloat(historyPurchaseVoucher[i].amount)
        }

        for (let i = 0; i < historyPurchaseVouchers.length; i++) {
            let getMonths = new Date(historyPurchaseVouchers[i].createdAt).getMonth()
            dataBulanVoucher[getMonths] += historyPurchaseVouchers[i].amount - historyPurchaseVouchers[i].adminFee
        }

        return res.json({
            success: true,
            data: dataBulan,
            date: new Date().getMonth(),
            deviceExpired: getDeivceExpired,
            dataBulanVoucher,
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


// export const getResouceMikrotik = async (req, res) => {
//   try {
//     const whereVendor = { userId: req.userId }

//     if (req.query.mikrotikId) {
//       whereVendor.vendorMikrotikId = {
//         [Op.in]: req.query.mikrotikId.split(',').map(Number)
//       }
//     }

//     const vendors = await Vendor.findAll({ where: whereVendor, raw: true })

//     let hotspotActive = []
//     let pppoeActive = []
//     let staticActive = []

//     const cleanResponse = (data) =>
//       Array.isArray(data) ? data.filter(r => r['!re'] !== '!empty') : []

//     for (const vendor of vendors) {
//       if (!vendor.vendorMikrotikId) continue

//       let client = null

//       try {
//         const mikrotik = await VendorMikrotik.findByPk(vendor.vendorMikrotikId, { raw: true })
//         if (!mikrotik) continue

//         client = new RouterOSAPI({
//           host: decryptData(mikrotik.host),
//           port: Number(decryptData(mikrotik.port)) || 8728,
//           user: decryptData(mikrotik.username),
//           password: decryptData(mikrotik.password),
//           timeout: 5000,
//           keepalive: false
//         })

//         await client.connect()

//         // =====================
//         // DETEKSI FEATURE
//         // =====================
//         let hasHotspot = true
//         try {
//           await client.write('/ip/hotspot/print')
//         } catch {
//           hasHotspot = false
//         }

//         // =====================
//         // QUERY AMAN
//         // =====================
//         if (hasHotspot) {
//           try {
//             const hs = await client.write('/ip/hotspot/active/print')
//             hotspotActive.push(
//               ...cleanResponse(hs).map(it => ({ ...it, vendorId: vendor.id , vendorMikrotikId : mikrotik.id }))
//             )
//           } catch (e) {
//             console.warn(`Hotspot active error @${vendor.vendorMikrotikId}`, e.message)
//           }
//         }

//         try {
//           const ppp = await client.write('/ppp/active/print')
//           console.log(ppp,'ini dia ada padahal')
//           pppoeActive.push(
//             ...ppp.map(it => ({ ...it, vendorId: vendor.id, vendorMikrotikId : mikrotik.id }))
//           )
//         } catch (e) {
//           console.warn(`PPP active error @${vendor.vendorMikrotikId}`, e.message)
//         }

//         try {
//           const arp = await client.write('/ip/arp/print')
//           staticActive.push(
//             ...cleanResponse(arp).map(it => ({ ...it, vendorId: vendor.id , vendorMikrotikId : mikrotik.id }))
//           )
//         } catch (e) {
//           console.warn(`ARP error @${vendor.vendorMikrotikId}`, e.message)
//         }

//       } catch (err) {
//         console.error(`MikroTik ${vendor.vendorMikrotikId} error:`, err.message)
//       } finally {
//         if (client) {
//           try {
//             await client.close()
//           } catch {}
//         }
//       }
//     }

//     return res.json({
//       success: true,
//       hotspotActive: hotspotActive.length,
//       pppoeActive: pppoeActive.length,
//       hotspotActiveList: hotspotActive,
//       staticActiveList: staticActive,
//       pppoeActiveList: pppoeActive
//     })

//   } catch (error) {
//     console.error(error)
//     return res.status(500).json({
//       success: false,
//       message: 'Gagal mengambil resource MikroTik'
//     })
//   }
// }


export const getResourceMikrotik = async (req, res) => {
    try {
        const vendors = await Vendor.findAll({
            where: {
                userId: req.userId
            }, raw: true
        })

        for (let i = 0; i < vendors.length; i++) {
            const element = vendors[i];
            await updateResourceMikrotik({ mikrotikId: element.vendorMikrotikId, vendorId: element.id })
        }

        return res.json({
            success: true
        })
    } catch (error) {
        console.error(error)
        return res.status(500).json({
            success: false,
            message: 'Gagal mengambil resource MikroTik'
        })
    }
}