import * as Sentry from "@sentry/node";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import { Op } from "sequelize";


export const listCoa = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = null,
        } = req.query

        let whereCondition = {}

        if(search){
            whereCondition = {
                [Op.or] : {
                    accountNo : {
                        [Op.like] : `%${search}%`
                    },
                    accountName : {
                        [Op.like] : `%${search}%`
                    },
                    accountType : {
                        [Op.like] : `%${search}%`
                    },
                    description : {
                        [Op.like] : `%${search}%`
                    },
                }
            }
        }

        const coaLists = await ChartOfAccount.findAndCountAll({
            where : whereCondition,
            order: [['accountNo', 'ASC']],
            limit : Number(pageSize),
            offset : (Number(page) - 1) * Number(pageSize)
        })

        return res.json({
            success: true,
            data : coaLists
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


export const createCoa = async (req, res) => {
    let validateData = []
    try {
        const createData = await ChartOfAccount.create(req.body)
        return res.json({
            success: true,
            message : "Data berhasil di tambahakan",
            data: createData
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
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


export const updateCoaList = async (req, res) => {
    const coaId = req.params.id
    try {
        await ChartOfAccount.update(req.body,{
            where : {
                id : coaId
            }
        })
        return res.json({
            success: true,
            message : "Data berhasil di ubah"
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


export const deleteCoas = async(req, res) => {
    const coaId = req.params.id
    try {
        await ChartOfAccount.destroy({
            where : {
                id : coaId
            }
        })

        return res.json({
            success : true,
            message : "Data berhasil di hapus"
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