import * as Sentry from "@sentry/node";
import Users from "../../models/Users.js";
import { Op, Sequelize , fn , col } from "sequelize";
import WhatsappModule from "../../models/WhatsappModule.js";
import OnlineUsers from "../../helper/UserOnline.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Vendor from "../../models/Vendor.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";


export const summaryCard = async (req, res) => {
    try {

        let userList = OnlineUsers.getListUser()
        let useOnline = await Users.findAndCountAll({
            where: {
                id: {
                    [Op.in]: userList.length > 0
                        ? userList.map(item => Number(item.id)).filter(item => !isNaN(item))
                        : []
                }
            }
        })

        const whatsappOnline = await WhatsappModule.findAndCountAll({
            where: {
                status: 1
            },
            include: [{
                model: Users
            }]
        })

        const getRekening = await Vendor.findAll({
            where: {
                balance: {
                    [Op.gt]: 0
                },
            },
            include: {
                model: Users,
                attributes: ['id', 'name', 'email', 'imageProfile']
            }
        })

        let whereSales = {
            where: {
                status: 'SUCCESS',
                [Op.and]: [
                    Sequelize.where(fn('MONTH', col('createdAt')), new Date().getMonth() + 1)
                ],
            }
        }

        const getSales = await BussinessHistoryPayment.findOne({
            attributes: [
                [Sequelize.fn('SUM', Sequelize.literal('amount')), 'totalSales']
            ],
            ...whereSales,
            raw: true
        })

        const countSales = await BussinessHistoryPayment.count({
            ...whereSales,
            raw: true
        })

        const countTransVoucherOnline = await HistoryPayment.count({
            where: {
                status: 'SUCCESS',
                paymentType: 'purchase_voucher'
            }
        })

        return res.json({
            success: true,
            data: useOnline,
            userList: userList,
            whatsappOnline,
            rekening: getRekening,
            countTransVoucherOnline,
            getSales,
            countSales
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