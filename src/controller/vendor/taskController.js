import TaskGroup from "../../models/TaskGroup.js";
import Sentry from "@sentry/node";
import TaskManagement from "../../models/TaskManagement.js";
import TaskReplay from "../../models/TaskReplay.js";
import { Op } from "sequelize";
import { DateTime } from "luxon";
import StatusTask from "../../models/StatusTask.js";
import TaskAsignUser from "../../models/TaskAsignUser.js";
import Users from "../../models/Users.js";
import TaskUserLike from "../../models/TaskUserLike.js";
import { sendNotifUser } from "../../helper/WebPush.js";
import { sendNotification, stripHtml } from "../../helper/HelperAll.js";
import Vendor from "../../models/Vendor.js";
import Member from "../../models/Member.js";
import SocketIo from "../../helper/Socket-io.js";

export const taskGroupList = async (req, res) => {
    try {
        const vendorId = req.vendorId
        const { page = null, pageSize = null, search = null } = req.query;

        let whereCondition = {}
        if (search) {
            whereCondition = {
                [Op.or]: [
                    { title: { [Op.like]: `%${search}%` } },
                    { description: { [Op.like]: `%${search}%` } },
                ]
            }
        }

        let includes = []
        if (req['userChildId']) {
            includes = [
                {
                    model: TaskManagement,
                    required: true,
                    attributes: [],
                    include: [
                        {
                            model: TaskAsignUser,
                            attributes: [],
                            required: true,
                            where: {
                                userId: req['userChildId']
                            }
                        }
                    ]
                }
            ]
        }

        includes.push({
            model: Vendor,
            attributes: ['id', 'name'],
            where: {
                userId: req.userId
            }
        })
        const taskGroupList = await TaskGroup.findAndCountAll({
            where: whereCondition,
            include: includes,
            offset: (page - 1) * pageSize,
            limit: pageSize
        });

        res.status(200).json({
            success: true,
            data: taskGroupList
        });
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const taskGroupCreate = async (req, res) => {
    let validateData = [];
    try {
        // return res.json(req.body)
        // const vendorId = req.vendorId
        const { title, description, indexGroup, mikrotikId } = req.body;

        const getVendor = await Vendor.findOne({
            where: {
                vendorMikrotikId: mikrotikId
            }
        })

        const taskGroup = await TaskGroup.create({
            title,
            description,
            vendorId: getVendor.id,
            transDate: DateTime.now().toFormat('yyyy-MM-dd'),
            indexGroup
        });

        return res.json({
            success: true,
            message: "Grup tugas berhasil dibuat",
            data: taskGroup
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

export const taskGroupUpdate = async (req, res) => {
    try {
        const { id } = req.params;
        const { title, description } = req.body;

        await TaskGroup.update({
            title,
            description
        }, { where: { id } });

        return res.json({
            success: true,
            message: "Grup tugas berhasil diubah",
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

export const taskGroupBulkUpdate = async (req, res) => {
    try {
        const { taskGroupList } = req.body;
        for (let i = 0; i < taskGroupList.length; i++) {
            await TaskGroup.update({
                indexGroup: i
            }, { where: { id: taskGroupList[i].id } });
        }
        return res.json({
            success: true,
            message: "Grup tugas berhasil diubah",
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


export const taskGroupDelete = async (req, res) => {
    try {
        const { id } = req.params;

        await TaskGroup.destroy({ where: { id } });

        return res.json({
            success: true,
            message: "Grup tugas berhasil dihapus",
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

export const taskList = async (req, res) => {
    try {
        const { id } = req.params;

        const { page = null, pageSize = null, search = null } = req.query;

        let whereCondition = {
            taskGroupId: id
        }

        if (search) {
            whereCondition = {
                taskGroupId: id,
                [Op.or]: {
                    title: { [Op.like]: `%${search}%` }
                }
            }
        }

        let whereUser = {}
        let required = false
        if (req['userChildId']) {
            required = true
            whereUser = {
                userId: req['userChildId']
            }
        }
        // return res.json(whereUser)
        let whereConditions = {
            where: whereCondition,
            include: [
                {
                    model: StatusTask,
                },
                {
                    model: TaskAsignUser,
                    required: required,
                    where: whereUser,
                    include: {
                        model: Users,
                        attributes: ['id', 'name', 'email', 'imageProfile']
                    }
                }
            ],
            order: [
                ['createdAt', 'DESC']
            ]
        }

        if (page) {
            whereConditions.offset = (Number(page) - 1) * Number(pageSize);
            whereConditions.limit = Number(pageSize);
        }

        const countAll = await TaskManagement.count({
            where: whereCondition,
            include: [
                {
                    model: StatusTask,
                },
            ],
            order: [
                ['createdAt', 'DESC']
            ]
        });
        const taskList = await TaskManagement.findAll(whereConditions);

        return res.json({
            success: true,
            data: {
                rows: taskList,
                count: countAll
            }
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

export const taskDetail = async (req, res) => {
    try {
        const { id } = req.params;
        const task = await TaskManagement.findOne({
            where: { id }, include: [
                {
                    model: StatusTask,
                },
                {
                    model: TaskAsignUser,
                    include: {
                        model: Users,
                        attributes: ['id', 'name', 'email', 'imageProfile']
                    }
                }
            ]
        });
        return res.json({ success: true, data: task });
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const taskCreate = async (req, res) => {
    let validateData = [];
    try {
        const { title, description, taskGroupId, asignUserId, priority, status, dueDate = null } = req.body;

        const getStatusTask = await StatusTask.findOne({
            where: {
                name: 'Pending',
                userId: null
            }
        })
        const task = await TaskManagement.create({
            taskGroupId,
            title,
            description,
            asignUserId,
            priority,
            statusTaskId: getStatusTask ? getStatusTask.id : null,
            dueDate,
            transDate: DateTime.now().toFormat('yyyy-MM-dd')
        })

        return res.json({
            success: true,
            message: "Tugas berhasil dibuat",
            data: task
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


export const taskUpdate = async (req, res) => {
    let validateData = [];
    try {
        const { id } = req.params;
        // return res.json(id)
        // return res.json(req.body)
        let dataUpdate = {};
        Object.keys(req.body).forEach(key => {
            if (key !== 'id') {
                dataUpdate[key] = req.body[key];
            }
        });

        const getTasks = await TaskManagement.findByPk(id, { include: { model: StatusTask, attributes: ['name'] } })
        const getUser = await Users.findByPk(req['userChildId'] || req['userId'])
        if (dataUpdate['statusTaskId']) {
            const getStatusTask = await StatusTask.findByPk(dataUpdate['statusTaskId'])
            const createLog = await TaskReplay.create({
                userId: getUser.id,
                name: getUser.name,
                message: `${getUser.name} Mengubah status tugas dari <b>${getTasks.status_task['name']}</b> menjadi <b>${getStatusTask.name}</b>`,
                taskManagementId: id,
                replayType: 'log'
            })

            const message = {
                icon: 'success',
                title: 'Perubahan Status Tugas',
                message: `${getUser.name} Mengubah status tugas dari ${getTasks.status_task['name']} menjadi ${getStatusTask.name}`,
                type: 'notif',
                isStore: false,
                isState: true,
                role: 'vendor',
                stateSetType: 'push',
                state: {
                    key: 'taskReplay',
                    value: createLog
                },
                store: [],
            };

            const getTask = await TaskManagement.findOne({
                attributes: ['id'],
                include: [
                    {
                        model: TaskAsignUser,
                        attributes: ['userId']
                    }
                ],
                where: {
                    id: id
                }
            })

            let userIds = req['userChildId'] ? req['userChildId'] : req['userId']

            let listUserId = getTask.task_asign_users.map(item => item.userId)
            if (req['userChildId']) {
                listUserId = listUserId.concat([Number(req.userId)])
            }
            listUserId = listUserId.filter(val => val != Number(userIds))
            await sendNotifUser(listUserId, message)
        }

        await TaskManagement.update(dataUpdate, { where: { id: id } });

        return res.json({
            success: true,
            message: "Tugas berhasil diubah",
        })
    } catch (error) {
        console.log(error, 'ini error')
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


export const taskDelete = async (req, res) => {
    try {
        const { id } = req.params;
        await TaskManagement.destroy({ where: { id } });
        return res.json({
            success: true,
            message: "Tugas berhasil dihapus",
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

export const taskReplayList = async (req, res) => {
    try {
        const { id } = req.params;

        const taskReplayList = await TaskReplay.findAll({
            where: { taskManagementId: id },
            include: [
                {
                    model: TaskManagement
                },
                {
                    model: Users,
                    attributes: ['id', 'name', 'email', 'imageProfile']
                },
                {
                    model: TaskUserLike,
                    include: [
                        {
                            model: Users,
                            attributes: ['id', 'name', 'email', 'imageProfile']
                        }
                    ]
                }
            ]
        });
        return res.json({
            success: true,
            data: taskReplayList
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

export const taskReplayCreate = async (req, res) => {
    try {
        const { message, taskManagementId, replayType = 'message' } = req.body;
        const userId = req['userChildId'] || req['userId']

        const getUser = await Users.findByPk(userId)
        const taskReplay = await TaskReplay.create({
            userId: getUser.id,
            name: getUser.name,
            message,
            taskManagementId,
            replayType
        })

        const getReplay = await TaskReplay.findOne({
            where: {
                id: taskReplay.id
            },
            include: [
                {
                    model: TaskManagement
                },
                {
                    model: Users
                },
                {
                    model: TaskUserLike,
                }
            ]
        })


        const getTask = await TaskManagement.findOne({
            attributes: ['id', 'title'],
            include: [
                {
                    model: TaskAsignUser,
                    attributes: ['userId']
                },
                {
                    model: TaskGroup
                }
            ],
            where: {
                id: taskManagementId
            }
        })

        if (getTask.task_group.title.includes('Keluhan Pelanggan')) {
            SocketIo.emit(`message_member_${taskManagementId}`,getReplay)
        } else {
            const messages = {
                icon: 'success',
                title: `Catatan Baru - ${getReplay.task_management.title}`,
                message: stripHtml(message),
                type: 'notif',
                isStore: false,
                isState: false,
                role: 'vendor',
                url: `${process.env.HOST_FRONTEND}/vendor/task/${taskManagementId}`,
                stateSetType: 'push',
                state: {
                    key: 'taskReplay',
                    value: getReplay
                },
                store: [],
            };
            let userIds = req['userChildId'] ? req['userChildId'] : req['userId']

            let listUserId = getTask.task_asign_users.map(item => item.userId)
            if (req['userChildId']) {
                listUserId = listUserId.concat([Number(req.userId)])
            }
            listUserId = listUserId.filter(val => val != Number(userIds))

            await sendNotifUser([listUserId], messages)
        }


        return res.json({
            success: true,
            message: "Catatan berhasil di buat",
            data: getReplay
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

export const taskReplayUpdate = async (req, res) => {
    try {
        const { id } = req.params;
        let bodyUpdate = {};
        Object.keys(req.body).forEach(key => {
            if (req.body[key] !== undefined) {
                bodyUpdate[key] = req.body[key];
            }
        });
        await TaskReplay.update(bodyUpdate, { where: { id } });
        return res.json({
            success: true,
            message: "Catatan berhasil di ubah",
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

export const taskReplayDelete = async (req, res) => {
    try {
        const { id } = req.params;
        const getReplays = await TaskReplay.findByPk(id)
        await TaskReplay.destroy({ where: { id } });

        return res.json({
            success: true,
            message: "Catatan berhasil di hapus",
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

export const taskReplayLike = async (req, res) => {
    try {
        const { id } = req.params;

        const create = await TaskUserLike.create({
            userId: req['userChildId'] || req['userId'],
            taskReplayId: id
        })

        const getTaskReplay = await TaskUserLike.findOne({
            where: {
                id: create.id
            },
            include: [
                {
                    model: Users,
                    attributes: ['id', 'name', 'email', 'imageProfile']
                }
            ]
        })

        return res.json({
            success: true,
            message: "Catatan di sukai",
            data: getTaskReplay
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

export const taskReplayLikeDelete = async (req, res) => {
    try {
        const { id } = req.params;
        await TaskUserLike.destroy({
            where: {
                taskReplayId: id,
                userId: req['userChildId'] || req['userId']
            }
        });
        return res.json({
            success: true,
            message: "Catatan di sukai dihapus",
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

export const taskCreateUser = async (req, res) => {
    try {
        const { taskManagementId, userId } = req.body;

        const checkUser = await TaskAsignUser.findOne({ where: { taskManagementId, userId } });
        if (checkUser) {
            return res.json({
                success: false,
                message: "User sudah ada di tugas",
            })
        }

        const getUser = await Users.findByPk(userId)
        const saya = await Users.findByPk(req['userChildId'] || req['userId'])
        const create = await TaskAsignUser.create({
            taskManagementId,
            userId
        });

        const getTask = await TaskAsignUser.findOne({ where: { id: create.id }, include: { model: Users, attributes: ['id', 'name', 'email', 'imageProfile'] } });

        const createLog = await TaskReplay.create({
            userId: req['userChildId'] || req['userId'],
            name: saya.name,
            message: `${saya.name} Menambahkan ${getUser.name} ke tugas`,
            taskManagementId,
            replayType: 'log'
        })

        sendNotification({
            title: `Tugas Di Tambahkan`,
            description: `${saya.name} Menambahkan Anda Ke Tugas`,
            slug: 'task_management',
            payload: null,
            route: '/vendor/task/' + taskManagementId,
            userId: getUser.id
        })

        const message = {
            icon: 'success',
            title: 'Tugas Di Tambahkan',
            message: `${saya.name} Menambahkan Anda Ke Tugas`,
            type: 'notif',
            isStore: false,
        };

        await sendNotifUser([getUser.id], message)

        return res.json({
            success: true,
            message: "Tugas berhasil diubah",
            data: getTask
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

export const taskUpdateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const { asignUserId } = req.body;

        await TaskAsignUser.destroy({ where: { taskManagementId: id } });
        for (let i = 0; i < asignUserId.length; i++) {
            await TaskAsignUser.create({
                taskManagementId: id,
                userId: asignUserId[i]
            });
        }

        const taskAsignUser = await TaskAsignUser.findAll({
            where: { taskManagementId: id },
            include: { model: Users, attributes: ['id', 'name', 'email', 'imageProfile'] }
        });
        return res.json({
            success: true,
            message: "Tugas berhasil diubah",
            data: taskAsignUser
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

export const taskDeleteUser = async (req, res) => {
    try {
        const { taskManagementId, userId } = req.params;
        await TaskAsignUser.destroy({ where: { taskManagementId, userId } });
        return res.json({
            success: true,
            message: "Tugas berhasil dihapus",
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
