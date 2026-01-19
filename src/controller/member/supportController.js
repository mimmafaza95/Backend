import CompanyInformation from "../../models/CompanyInformation.js"
import Member from "../../models/Member.js"
import StatusTask from "../../models/StatusTask.js"
import TaskGroup from "../../models/TaskGroup.js"
import TaskManagement from "../../models/TaskManagement.js"
import TaskReplay from "../../models/TaskReplay.js"
import Users from "../../models/Users.js"
import Vendor from "../../models/Vendor.js"
import { DateTime } from "luxon";
import { sendNotifUser } from "../../helper/WebPush.js";
import { sendNotification, stripHtml } from "../../helper/HelperAll.js";
import SocketIo from "../../helper/Socket-io.js"
import TaskAsignUser from "../../models/TaskAsignUser.js";
import TaskUserLike from "../../models/TaskUserLike.js"
import OnlineUsers from "../../helper/UserOnline.js";
import { Op } from "sequelize"

export const chatList = async (req, res) => {
    const { page = 1, pageSize = 10 } = req.query

    try {
        const getMember = await Member.findOne({
            where: { userId: req.userId },
        })

        const listUSer = OnlineUsers.getListUser()

        if (!getMember) {
            return res.json({
                success: false,
                message: 'Pelanggan tidak ditemukan',
            })
        }

        const task = await TaskManagement.findOne({
            where: { memberId: getMember.id },
            include: [
                {
                    model: TaskAsignUser
                }
            ]
        })



        let availableAdmin = 0
        const getVendor = await Vendor.findByPk(req.vendorId)
        let listuserAccess = task?.task_asign_users.map(item => item.userId) || []
        if(task?.['task_asign_users'].length > 0){
            listuserAccess = listuserAccess.concat([getVendor.userId])
        }

        const getUserOnline = await Users.findAll({
            where: {
                id: {
                    [Op.in] : listuserAccess
                }
            },
            attributes : ['isOnline']
        })

        getUserOnline.forEach(item => {
            if (item.isOnline) {
                availableAdmin += 1
            }
        });

        if (!task) {
            return res.json({
                success: true,
                data: { count: 0, rows: [] },
                taskManagementId: null,
                availableAdmin: availableAdmin,
            })
        }
        // Hitung total pesan
        const totalCount = await TaskReplay.count({
            where: { taskManagementId: task.id, replayType: 'message' },
        })

        // Hitung offset dari belakang
        const offset = Math.max(totalCount - page * pageSize, 0)
        const limit = Math.min(pageSize, totalCount - offset)

        const chat = await TaskReplay.findAll({
            where: { taskManagementId: task.id, replayType: 'message' },
            limit,
            offset,
            order: [['id', 'ASC']], // tetap ASC agar urutan natural
        })

        return res.json({
            success: true,
            data: {
                count: totalCount,
                rows: chat,
            },
            taskManagementId: task?.['id'] || null,
            availableAdmin: availableAdmin,
        })
    } catch (error) {
        console.error(error)
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}



export const sendMessage = async (req, res) => {
    const { message } = req.body
    try {
        // return res.json(req.vendorId)
        if (!message) {
            return res.status(400).json({
                success: false,
                message: 'validation_error',
                error: [
                    {
                        path: 'message',
                        message: 'Pesan wajib di isi'
                    }
                ]
            })
        }

        const getUser = await Users.findByPk(req.userId, {
            include: {
                model: Member
            }
        })

        if (getUser) {
            const getVendor = await Vendor.findOne({
                where: {
                    id: req.vendorId
                },
                include: {
                    model: CompanyInformation
                }
            })
            // return res.json(getVendor)
            let getTaskGroup = await TaskGroup.findOne({
                where: {
                    title: "Keluhan Pelanggan",
                    companyInformationId: getVendor.companyInformationId,
                }
            })

            if (!getTaskGroup) {
                getTaskGroup = await TaskGroup.create({
                    title: "Keluhan Pelanggan",
                    vendorId: req.vendorId,
                    description: "",
                    transDate: DateTime.now().toFormat('yyyy-MM-dd'),
                    indexGroup: 0,
                    companyInformationId: getVendor.companyInformationId
                })
            }

            const getStatus = await StatusTask.findOne({
                where: {
                    name: "Pending"
                }
            })

            let task = await TaskManagement.findOne({
                where: {
                    memberId: getUser.member.id,
                    statusTaskId: getStatus.id
                }
            })

            if (!task) {
                const bodyTask = {
                    title: `CUST-${getUser.member.customerCode} - ${getUser.name}`,
                    description: "Keluhan Pelanggan",
                    priority: "Tinggi",
                    statusTaskId: getStatus.id || 1,
                    memberId: getUser.member.id,
                    taskGroupId: getTaskGroup.id
                }
                task = await TaskManagement.create(bodyTask)
            }

            const createMessage = await TaskReplay.create({
                name: getUser?.['name'],
                message,
                taskManagementId: task.id,
                replayType: 'message',
                userId: getUser.id
            })

            res.json({
                success: true,
                message: "Pesan berhasil di kirim",
                data: createMessage
            })

            const getTaskUser = await TaskAsignUser.findAll({
                where: {
                    taskManagementId: task.id
                }
            })

            const messagesVendor = {
                icon: 'secondary',
                title: `${task.title}`,
                message: message,
                type: 'notif_message',
                isStore: false,
                isState: false,
                role: 'vendor',
                url: `${process.env.HOST_FRONTEND}/vendor/task/${task.id}`,
                stateSetType: 'push',
                state: {
                    key: 'taskReplay',
                    value: createMessage
                },
                store: [],
            };

            let listUserId = getTaskUser.map(item => item.userId)
            if (!listUserId.find(val => val == getVendor.userId)) {
                listUserId = listUserId.concat([getVendor.userId])
            }

            const getTaskMessage = await TaskReplay.findByPk(createMessage.id, {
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

            SocketIo.emit(`vendor_task_message_${task.id}`, getTaskMessage)

            await sendNotifUser(listUserId, messagesVendor)

            // for (let i = 0; i < listUserId.length; i++) {
            //     const element = listUserId[i];
            //     sendNotification({
            //         title: `Pesan baru - ${getUser.name}`,
            //         description: message,
            //         slug: 'task_management',
            //         payload: null,
            //         route: '/vendor/task/' + task.id,
            //         userId: element
            //     })
            // }

        } else {
            return res.json({
                success: false,
                message: 'Pelanggan tidak di temukan',
                data: null
            })
        }
    } catch (error) {
        console.log(error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}