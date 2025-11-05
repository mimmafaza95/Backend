import * as Sentry from "@sentry/node"
import PaymentMethod from "../../models/PaymentMethod.js"

export const getPaymentMethodList = async(req, res) => {
    try {
        const data = await PaymentMethod.findAll()
        return res.json({
            success: true,
            data : data
        })

    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success : false,
            message : error.toString()
        })
    }
}


export const createPaymentMethod = async(req, res) => {
    try {
        let request = req.body.map(item => {
            return {...item,...{isActive:true}}
        })
        await PaymentMethod.bulkCreate(request)
        return res.json({
            success: true,
            message : "Data berhasil di tambahkan"
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: error.errors.map(item => {
                    return {
                        message : item.message,
                        path : item.path
                    }
                })
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}