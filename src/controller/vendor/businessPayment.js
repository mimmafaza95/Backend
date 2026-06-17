import { Op } from "sequelize"
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js"
import Package from "../../models/Package.js"
import * as Sentry from "@sentry/node";

export const getBusinessPaymentList = async(req, res) => {
    try {
        const {
            page = 1,
            pageSize = 10,
            search = null,
            sortKey = 'createdAt',
            sortOrder = 'DESC',
            status = ''
        } = req.query

        let whereCondition = {
            userId: req.userId,
            paymentType: 'payment_package'
        }

        if (search) {
            whereCondition = {
                userId: req.userId,
                paymentType: 'payment_package',
                [Op.or]: {
                    title: {
                        [Op.like]: `%${search}%`
                    },
                    invoiceId: {
                        [Op.like]: `%${search}%`
                    },
                    amount: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        if(status){
            whereCondition['status'] = status
        }

        let data = await BussinessHistoryPayment.findAndCountAll({
            where: whereCondition,
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
            order : [[sortKey,sortOrder]],
            raw: true,
            nest: true
        })

        for (let i = 0; i < data.rows.length; i++) {
            const itemPayload = JSON.parse(data.rows[i].payload);
            if(data.rows[i].paymentType === 'payment_package'){
                const getPackage = await Package.findOne({
                    where : {
                        id : Number(itemPayload.packageId)
                    },
                    attributes : ['name','price','maxCustomer','maxRouter','maxSmtp','maxDevice'],
                    raw: true,
                    nest: true
                })
                if(getPackage){
                    data.rows[i]['package'] = getPackage
                }
            }
        }
        return res.json({
            success: true,
            data: data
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