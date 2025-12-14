import * as Sentry from "@sentry/node";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import { Op } from "sequelize";
import { handleError } from "../../helper/HelperAll.js";


export const listCoa = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = null,
            accountType = null,
            isAdmin = 'false'
        } = req.query

        let whereCondition = {}

        if (search) {
            whereCondition = {
                [Op.or]: {
                    accountNo: {
                        [Op.like]: `%${search}%`
                    },
                    accountName: {
                        [Op.like]: `%${search}%`
                    },
                    accountType: {
                        [Op.like]: `%${search}%`
                    },
                    description: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        let dataWhere = {
            where: whereCondition,
            order: [['accountType', 'ASC']],
        }

        if(isAdmin == 'true'){
            whereCondition['userId'] = null
        }

        if (accountType) {
            whereCondition['accountType'] = {
                [Op.in]: accountType.toString().split(',')
            }
        }

        if (page) {
            dataWhere['limit'] = Number(pageSize)
            dataWhere['offset'] = (Number(page) - 1) * Number(pageSize)
        }

        const coaLists = await ChartOfAccount.findAndCountAll(dataWhere)

        return res.json({
            success: true,
            data: coaLists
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
            message: "Data berhasil di tambahakan",
            data: createData
        })
    } catch (error) {
        return handleError(res, error)
    }
}


export const updateCoaList = async (req, res) => {
    const coaId = req.params.id
    try {
        const getCoa = await ChartOfAccount.findByPk(coaId)

        if (!getCoa) {
            return res.json({
                success: false,
                message: "Akun perkiraan tidak di temukan"
            })
        }

        await ChartOfAccount.update(req.body, {
            where: {
                id: coaId
            }
        })

        return res.json({
            success: true,
            message: "Data berhasil di ubah"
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


export const deleteCoas = async (req, res) => {
    const coaId = req.params.id
    try {
        await ChartOfAccount.destroy({
            where: {
                id: coaId
            }
        })

        return res.json({
            success: true,
            message: "Data berhasil di hapus"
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