import * as Sentry from "@sentry/node"
import HistoryPayment from "../../models/HistoryPayment.js"
import { DateTime } from "luxon"
import { Op } from "sequelize"
import { decryptData, getLastDateOfCurrentMonth } from "../../helper/HelperAll.js"
import Member from "../../models/Member.js"
import Users from "../../models/Users.js"
import { setPaymentDefault, setPaymentFlip, setPaymentMidtrans, setPaymentTripay, setPaymentXendit } from "../../helper/paymentGetway.js"
import Vendor from "../../models/Vendor.js"
import axios from "axios"
import RekeningVendor from "../../models/RekeningVendor.js"

export const getBilling = async (req, res) => {
    try {
        // return res.json(req.memberId)
        let billings = await HistoryPayment.findOne({
            where: {
                memberId: req.memberId,
                monthYear: DateTime.now().setZone('Asia/Jakarta').toFormat('yyyy-MM')
            },
            include: {
                model: Member,
                attributes: ['id', 'customerCode'],
                include: {
                    model: Vendor,
                    attributes: ['id', 'name', 'vendorLogo', 'email']
                }
            },
            order: [['createdAt', 'DESC']]
        })

        if (!billings) {
            billings = await HistoryPayment.findOne({
                where: {
                    memberId: req.memberId,
                    monthYear: DateTime.now().minus({ month: 1 }).setZone('Asia/Jakarta').toFormat('yyyy-MM')
                },
                include: {
                    model: Member,
                    attributes: ['id', 'customerCode'],
                    include: {
                        model: Vendor,
                        attributes: ['id', 'name', 'vendorLogo', 'email']
                    }
                },
                order: [['createdAt', 'DESC']]
            })
        }

        const getMember = await Member.findOne({
            where : {
                userId : req.userId
            }
        })

        return res.json({
            success: true,
            data: billings,
            memberType : getMember.memberType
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


export const billingsList = async (req, res) => {
    try {
        let {
            page = 1,
            pageSize = 10,
            search = null,
            startDate = null,
            endDate = null,
            status = null
        } = req.query

        let whereCondition = {
            where: {
                memberId: req.memberId
            },
            include: {
                model: Member,
                attributes: ['id', 'customerCode'],
            },
            order: [['createdAt', 'DESC']],
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize)
        }

        if (search) {
            whereCondition.where = {
                memberId: req.memberId,
                [Op.or]: {
                    title: {
                        [Op.like]: `%${search}%`
                    },
                    invoiceId: {
                        [Op.like]: `%${search}%`
                    }
                }
            }
        }
        // return res.json(tglMulai)
        if (startDate && endDate) {
            let tglMulai = DateTime.fromFormat(startDate, 'yyyy-MM', { zone: 'Asia/Jakarta' }).startOf('month').toJSDate()
            let tglAkhir = DateTime.fromFormat(endDate, 'yyyy-MM', { zone: 'Asia/Jakarta' }).startOf('month').toJSDate()
            whereCondition.where['createdAt'] = {
                [Op.between]: [tglMulai, tglAkhir]
            }
        }

        if (status) {
            whereCondition.where['status'] = status
        }

        const billings = await HistoryPayment.findAndCountAll(whereCondition)

        return res.json({
            success: true,
            data: billings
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

export const historyPaymentDetail = async (req, res) => {
    try {

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const paymentBilling = async (req, res) => {
    try {
        const { historyPaymentId, paymentMethod } = req.body
        // return res.json(req.body)
        const history = await HistoryPayment.findOne({
            where: {
                id: historyPaymentId
            },
            include: [
                {
                    model: Member,
                    required: true,
                    attributes: ['customerCode', 'id', 'price', 'vendorId'],
                    include: {
                        model: Users,
                        required: true,
                        attributes: ['id', 'name', 'email']
                    }
                }
            ],
            raw: true,
            nest: true
        })

        const akhirBulan = getLastDateOfCurrentMonth()

        let vendor = await Vendor.findOne({
            where: {
                id: history.member.vendorId
            },
            raw: true,
            nest: true
        })

        const getRekeneing = await RekeningVendor.findOne({
            where: {
                userId: vendor.userId
            }
        })

        vendor['key1'] = getRekeneing.key1
        vendor['key2'] = getRekeneing.key2

        const tglSekarang = DateTime.now().setZone('Asia/Jakarta').toFormat('dd')
        const parmas = {
            vendor: vendor,
            members: history.member,
            amount: history.totalAmount + history.adminFee,
            akhirBulan: akhirBulan - Number(tglSekarang),
            history: history,
            paymentMethod,
        }
        // return res.json(parmas)
        let response = {
            success: false,
            paymentUrl: null
        }

        if (history) {
            if (!history.paymentUrl) {
                if (getRekeneing.vendorPaymentType === 'default') {
                    response = await setPaymentDefault(parmas)
                }

                if (getRekeneing.vendorPaymentType === 'flip') {
                    response = await setPaymentFlip(parmas)
                }

                if (getRekeneing.vendorPaymentType === 'midtrans') {
                    response = await setPaymentMidtrans(parmas)
                }

                if (getRekeneing.vendorPaymentType === 'xendit') {
                    response = await setPaymentXendit(parmas)
                }

                if (getRekeneing.vendorPaymentType === 'tripay') {
                    response = await setPaymentTripay(parmas)
                }
            } else {
                response['success'] = true
                response['paymentUrl'] = history.paymentUrl
            }

            return res.json(response)
        } else {
            return res.json({
                success: false,
                message: "Tagihan tidak di temukan"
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


export const getListPaymentChannel = async (req, res) => {
    try {
        const userId = req.query.userId

        const getRekening = await RekeningVendor.findOne({
            where: {
                userId: userId
            }
        })

        let baseURrl = process.env.NODE_ENV != 'development' ?
            'https://tripay.co.id/api-sandbox/merchant/payment-channel' :
            'https://tripay.co.id/api/merchant/payment-channel';


        // const btoaEncode = btoa(`${decryptData(getVendor.key1)}:`)
        const getList = await axios.get(baseURrl, {
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json",
                "Authorization": `Bearer ${decryptData(getRekening.key1)}`
            }
        })

        if (getList.data.success) {
            const groupedData = getList.data.data.reduce((acc, curr) => {
                const key = curr.group;
                if (!acc[key]) {
                    acc[key] = [];
                }
                acc[key].push({
                    group: curr.group,
                    code: curr.code,
                    name: curr.name,
                    icon_url: curr.icon_url,
                    active: curr.active,
                });
                return acc;
            }, {});

            return res.json({
                success: true,
                data: groupedData
            })
        } else {
            return res.json({
                success: false,
                message: getList.data.message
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