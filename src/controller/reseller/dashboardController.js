import HistoryPayment from "../../models/HistoryPayment.js"
import Vendor from "../../models/Vendor.js"
import VendorMikrotik from "../../models/VendorMikrotik.js"
import { decryptData } from "../../helper/HelperAll.js"
import { RouterOSAPI } from 'node-routeros';
import AccountList from "../../models/AccountList.js";
import VoucherGenerator from "../../models/VoucherGenerator.js";
import { DateTime } from "luxon";
import { Op } from "sequelize";
import VendorPackage from "../../models/VendorPackage.js";

export const summaryDashboard = async (req, res) => {
    const { filterType, startDate, endDate } = req.body

    try {
        let output = {
            voucherSold: 0,
            income: 0,
        }

        let dateFilter = {}

        const now = DateTime.local()

        switch (filterType) {
            case 'daily': {
                const start = DateTime.now().startOf('day')
                const end = DateTime.now().endOf('day')
                dateFilter = {
                    [Op.between]: [start.toJSDate(), end.toJSDate()],
                }
                break
            }

            case 'weekly': {
                const startOfWeek = now.startOf('week') // Senin
                const endOfWeek = now.endOf('week') // Minggu

                dateFilter = {
                    [Op.between]: [startOfWeek.toJSDate(), endOfWeek.toJSDate()],
                }
                break
            }

            case 'monthly': {
                const startOfMonth = now.startOf('month')
                const endOfMonth = now.endOf('month')
                dateFilter = {
                    [Op.between]: [startOfMonth.toJSDate(), endOfMonth.toJSDate()],
                }
                break
            }

            case 'select_month': {
                if (!startDate || !endDate) {
                    return res.status(400).json({
                        success: false,
                        message: 'startDate dan endDate diperlukan untuk filter select_month',
                    })
                }

                const start = DateTime.fromISO(startDate).plus({ days: 1 }).setZone('Asia/Jakarta').startOf('day')
                const end = DateTime.fromISO(endDate).setZone('Asia/Jakarta').endOf('day')
                // return res.json([start.toJSDate(), end.toJSDate()])
                dateFilter = {
                    [Op.between]: [start.toJSDate(), end.toJSDate()],
                }
                break
            }

            default:
                return res.status(400).json({
                    success: false,
                    message: 'filterType tidak valid',
                })
        }

        // return res.json(dateFilter)
        // Data voucher sold
        output.voucherSold = await HistoryPayment.count({
            where: {
                userid: req.userId,
                status: 'SUCCESS',
                paymentType: 'purchase_voucher_generator',
                createdAt: dateFilter,
            },
        })

        // Total income
        output.income = await HistoryPayment.sum('amount', {
            where: {
                userid: req.userId,
                status: 'SUCCESS',
                paymentType: 'purchase_voucher_generator',
                createdAt: dateFilter,
            },
        }) || 0

        // Voucher aktif


        return res.json({
            success: true,
            data: output,
        })
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}



export const chartDashboard = async (req, res) => {
    const { filterType, startDate, endDate } = req.body

    try {
        const start = DateTime.fromISO(startDate).setZone('Asia/Jakarta').startOf('day')
        const end = DateTime.fromISO(endDate).setZone('Asia/Jakarta').endOf('day')

        let footerChart = []
        let valueChart = []

        // Format Sequelize date range filter
        const dateFilter = {
            [Op.between]: [start.toJSDate(), end.toJSDate()],
        }

        // Ambil data dari database
        const getHistory = await HistoryPayment.findAll({
            where: {
                userid: req.userId,
                status: 'SUCCESS',
                paymentType: 'purchase_voucher_generator',
                createdAt: dateFilter,
            },
        })

        // Grouping berdasarkan filterType
        if (filterType === 'daily') {
            const jamUnik = [...new Set(getHistory.map(h =>
                DateTime.fromJSDate(h.createdAt).setZone('Asia/Jakarta').toFormat('HH:00')
            ))].sort()

            footerChart = jamUnik

            valueChart = jamUnik.map(hour => {
                const total = getHistory
                    .filter(h => DateTime.fromJSDate(h.createdAt).setZone('Asia/Jakarta').toFormat('HH:00') === hour)
                    .reduce((sum, h) => sum + (h.amount || 0), 0)
                return total
            })
        } else if (filterType === 'weekly') {
            const days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']
            footerChart = days

            valueChart = days.map((_, index) => {
                const total = getHistory
                    .filter(h => DateTime.fromJSDate(h.createdAt).setZone('Asia/Jakarta').weekday === index + 1)
                    .reduce((sum, h) => sum + (h.amount || 0), 0)
                return total
            })
        } else if (filterType === 'monthly') {
            const selectedMonth = DateTime.now().setZone('Asia/Jakarta').startOf('month')
            const daysInMonth = selectedMonth.daysInMonth
            footerChart = Array.from({ length: daysInMonth }, (_, i) => String(i + 1).padStart(2, '0'))

            valueChart = footerChart.map(day => {
                const total = getHistory
                    .filter(h => {
                        const created = DateTime.fromJSDate(h.createdAt).setZone('Asia/Jakarta')
                        return created.toFormat('dd') === day &&
                            created.hasSame(selectedMonth, 'month') &&
                            created.hasSame(selectedMonth, 'year')
                    })
                    .reduce((sum, h) => sum + (h.amount || 0), 0)
                return total
            })
        } else if (filterType === 'select_month') {
            const startMonth = DateTime.fromISO(startDate).startOf('month')
            const endMonth = DateTime.fromISO(endDate).startOf('month')
            const months = []
            let cursor = startMonth

            while (cursor <= endMonth) {
                months.push(cursor)
                cursor = cursor.plus({ months: 1 })
            }

            footerChart = months.map(m => m.setLocale('id').toFormat('LLLL yyyy'))

            valueChart = months.map(m => {
                const start = m.startOf('month')
                const end = m.endOf('month')
                const total = getHistory
                    .filter(h => {
                        const created = DateTime.fromJSDate(h.createdAt).setZone('Asia/Jakarta')
                        return created >= start && created <= end
                    })
                    .reduce((sum, h) => sum + (h.amount || 0), 0)
                return total
            })
        }

        return res.status(200).json({
            success: true,
            data: {
                footerChart,
                valueChart,
            },
        })
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}


export const bestSellerDashboard = async (req, res) => {
    try {
        const mikrotikId = req.query.mikrotikId
        const getVendor = await Vendor.findOne({
            where : {
                vendorMikrotikId : mikrotikId
            }
        })
        
        const getPaket = await VendorPackage.findAll({
            where: {
                packageType: 'hotspot',
                vendorId: getVendor.id,
                type: 'voucher'
            }
        })


        // return res.json(getHistory)
        let total  = 0;
        let voucherOutput = []
        for (let i = 0; i < getPaket.length; i++) {
            let item = getPaket[i]
            const getHistory = await HistoryPayment.count({
                include: {
                    model: AccountList,
                    attributes : ['profile'],
                    as: 'voucher',
                    where : {
                        profile : item.profile
                    },
                    required: true
                },
                where: {
                    userid: req.userId,
                    status: 'SUCCESS',
                    paymentType: 'purchase_voucher_generator',
                },
                attributes : ['invoiceId','referenceId'],
            })
            total += getHistory
            let dataVoucher = {
                name: item.name,
                count : getHistory,
                percentage : 0
            }
            voucherOutput.push(dataVoucher)
        }

        voucherOutput.forEach(item => {
            item.percentage = (total * 100) / item.count
        })

        return res.json({
            success: true,
            data: {
                total : total,
                list : voucherOutput
            }
        })

    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}


export const voucerActiveList = async (req, res) => {
    try {
        let output = await getVoucherActive(req);
        return res.json({
            success: true,
            data: output
        })
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}


async function getVoucherActive(req) {
    try {
        const getVendor = await Vendor.findByPk(req.vendorId)
        if (getVendor) {
            const getVoucherList = await AccountList.findAll({
                include: {
                    model: VoucherGenerator,
                    attributes: [],
                    where: {
                        resellerId: req.userId
                    },
                    required: true
                },
                attributes: ['username'],
                where: {
                    status: 1
                }
            })

            const getMikrotik = await VendorMikrotik.findByPk(getVendor.vendorMikrotikId)
            if (getMikrotik) {
                const params = {
                    host: decryptData(getMikrotik.host),
                    port: decryptData(getMikrotik.port),
                    user: decryptData(getMikrotik.username),
                    password: decryptData(getMikrotik.password),
                    logging: true
                }
                // return params
                const clientMikrotik = new RouterOSAPI(params);
                await clientMikrotik.connect()
                let getVoucher = []
                try {
                    getVoucher = await clientMikrotik.write('/ip/hotspot/active/print')
                } catch (error) {
                    console.log(error)
                }
                await clientMikrotik.close();
                if (getVoucher.length > 0) {
                    let dataFilter = getVoucher.filter(val => getVoucherList.includes(u => u.username == val['user']))
                    return {
                        count: dataFilter.length,
                        list: dataFilter,
                    }
                } else {
                    return {
                        count: 0,
                        list: [],
                    }
                }
            } else {
                return {
                    count: 0,
                    list: [],
                }
            }
        } else {
            return {
                count: 0,
                list: [],
            }
        }
    } catch (error) {
        return {
            count: 0,
            list: [],
        }
    }

}