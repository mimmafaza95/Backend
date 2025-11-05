import StatusTask from "../../models/StatusTask.js";
import { Op } from "sequelize";
import Sentry from "@sentry/node";
import TaskManagement from "../../models/TaskManagement.js";

export const statusTaskList = async (req, res) => {
    try {
        const status = await StatusTask.findAll({
            where: {
                [Op.or]: [
                    {
                        userId: null
                    },
                    {
                        userId: req.userId
                    }
                ]
            },
            order: [
                ['createdAt', 'ASC']
            ]
        });
        res.status(200).json({ success: true, data: status });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
}

export const statusTaskCreate = async (req, res) => {
    let validateData = [];
    try {
        const status = await StatusTask.create({...req.body, userId: req.userId});
        res.status(200).json({ success: true, message: "Status berhasil dibuat", data: status });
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
                message: 'Validasi gagal',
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

export const statusTaskUpdate = async (req, res) => {
    let validateData = [];
    try {
        const { params } = req.body
        for (const item of params) {
            await StatusTask.update({...item}, { where: { id: item.id } });
        }
        res.status(200).json({ success: true, message: "Status berhasil diubah" });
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
                message: 'Validasi gagal',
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

export const statusTaskDelete = async (req, res) => {
    try {
        await StatusTask.destroy({ where: { id: req.params.id, userId: req.userId } });

        const getPending = await StatusTask.findOne({ where: { name: 'Pending' } });
        if(getPending){
            await TaskManagement.update({ statusTaskId: getPending.id }, { where: { statusTaskId: null } });
        }
        res.status(200).json({ success: true, message: "Status berhasil dihapus" });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
}
