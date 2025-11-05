import HistoryPayment from '../../models/HistoryPayment.js'
import RekeningVendor from '../../models/RekeningVendor.js'
import { Op } from 'sequelize'
import * as Sentry from '@sentry/node'

export const getHistoryPayment = async (req, res) => {
    try {
        const { page = 1, pageSize = 10, search = '', status } = req.query
        
        let whereCondition = {
            paymentType : {
                [Op.not] : 'withdraw'
            }
        }
        
        if (search) {
            whereCondition = {
                paymentType : {
                    [Op.not] : 'withdraw'
                },
                [Op.or]: {
                    userId: {
                        [Op.like]: `%${search}%`
                    },
                    name: {
                        [Op.like]: `%${search}%` 
                    },
                    invoiceId: {
                        [Op.like]: `%${search}%`
                    }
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

        // Tambahkan data rekening untuk setiap history
        for (let i = 0; i < history.rows.length; i++) {
            const item = history.rows[i]
            if(item.paymentType == 'withdraw'){
                const getRekening = await RekeningVendor.findOne({
                    where: {
                        userId: item.userId
                    }
                })
    
                if (getRekening) {
                    item.dataValues['rekening'] = getRekening
                }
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
