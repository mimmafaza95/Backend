import * as Sentry from "@sentry/node"
import LogActivity from "../../models/LogActivity.js"
import { Op } from "sequelize"

export const getLogActivity = async (req, res) => {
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
                    title : {
                        [Op.like] : `%${search}%`
                    }
                }
            }
        }

        const log = await LogActivity.findAndCountAll({
            where : whereCondition,
            limit: Number(pageSize),
            offset: (Number(page) - 1) * Number(pageSize),
            order: [['createdAt', 'DESC']]
        })
        return res.json({
            success: true,
            data: log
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


export const deleteLog = async (req, res) => {
    const { listId } = req.body
    try {

        // return res.json(listId)
        await LogActivity.destroy({
            where : {
                id: {
                    [Op.in] : listId
                }
            }
        })

        return res.json({
            success: true,
            data : "Log Aktivitas Berhasil di hapus"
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