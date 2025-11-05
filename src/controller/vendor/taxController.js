import * as Sentry from "@sentry/node"
import TaxModule from "../../models/TaxModule.js";

export const getTaxList = async (req, res) => {
    try {
        const taxData = await TaxModule.findAll({
            where: {
                userId: req.userId
            },
        })

        return res.json({
            success: true,
            data: taxData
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

export const createTax = async (req, res) => {
    try {
        req.body['userId'] = Number(req.userId)
        await TaxModule.create(req.body)
        return res.json({
            success: true,
            data : [],
            message: "Pengaturan Pajak Berhasil Di Ubah"
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        let validateData = []
        if (error['name'] === 'SequelizeValidationError') {
            validateData = validateData.concat(error.errors.map(item => {
                return {
                    message: item.message,
                    path: item.path
                }
            }))
        }
        if (validateData.length > 0) {
            return res.status(400).json({
                success: false,
                message: error['name'] ?? '',
                error: validateData
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}


export const updateTax = async (req, res) => {
    try {
        await TaxModule.update(req.body,{
            where : {
                id : req.params.id
            }
        })
        return res.json({
            success: true,
            data : [],
            message: "Pengaturan Pajak Berhasil Di Ubah"
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        let validateData = []
        if (error['name'] === 'SequelizeValidationError') {
            validateData = validateData.concat(error.errors.map(item => {
                return {
                    message: item.message,
                    path: item.path
                }
            }))
        }
        if (validateData.length > 0) {
            return res.status(400).json({
                success: false,
                message: error['name'] ?? '',
                error: validateData
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}


export const deleteTax = async (req, res) => {
    try {
        await TaxModule.destroy({
            where : {
                id : req.params.id
            }
        })
        return res.json({
            success: true,
            data : [],
            message: "Pengaturan Pajak Berhasil Di Hapus"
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