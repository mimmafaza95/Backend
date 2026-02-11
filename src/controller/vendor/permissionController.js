import * as Sentry from "@sentry/node";
import UserPermissions from "../../models/UserPermissions.js";
import Users from "../../models/Users.js";
import bcrypt from "bcryptjs"
import VendorMikrotik from "../../models/VendorMikrotik.js";
import jwt from "jsonwebtoken";

import dotenv from "dotenv";
import { Op } from "sequelize";
import Vendor from "../../models/Vendor.js";
dotenv.config();

export const permissionList = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = null,
            role = null,
            mikrotikId = null,
            reseller = 'true'
        } = req.query

        let whereCondition = {
            userId: req.userId
        }

        if (search) {
            whereCondition = {
                userId: req.userId,
                [Op.or]: {
                    name: {
                        [Op.like]: `%${search}%`
                    },
                    email: {
                        [Op.like]: `%${search}%`
                    },
                    '$user_permission.whatsappNo$': {
                        [Op.like]: `%${search}%`
                    },
                    roleName: {
                        [Op.like]: `%${search}%`
                    }
                }
            }
        }

        if (reseller == 'false') {
            whereCondition['role'] = {
                [Op.not]: 'reseller'
            }
        }

        if (mikrotikId) {
            whereCondition['$user_permission.mikrotikAccessList$'] = {
                [Op.like]: `%${mikrotikId}%`
            }
        }

        if (role) {
            whereCondition['role'] = role
        }

        let whereAll = {
            where: whereCondition,
            include: {
                model: UserPermissions,
                required: true
            },
            order: [['createdAt', 'DESC']],
        }

        if (page) {
            whereAll['limit'] = Number(pageSize)
            whereAll['offset'] = Number(page - 1) * Number(pageSize)
        }

        const usersList = await Users.findAndCountAll(whereAll)
        return res.json({
            success: true,
            data: usersList
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            message: error.toString()
        })
    }
}

export const createUser = async (req, res) => {
    let validateData = []
    let { name, email, password, mikrotikList, permissions, roleName, whatsappNo } = req.body
    const salt = await bcrypt.genSalt()
    try {
        if (permissions.length == 0 && roleName != 'Reseller') {
            validateData.push({
                message: "Izin halaman wajib di pilih",
                path: 'permissions'
            })
        }

        if (!roleName) {
            validateData.push({
                message: "Role wajib di isi",
                path: 'roleName'
            })
        }

        if (mikrotikList.length == 0) {
            validateData.push({
                message: "Akses mikrotik belum di pilih",
                path: 'mikrotikList'
            })
        }

        await Users.build({ name, email, password }).validate()

        if (validateData.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'SequelizeValidationError',
                error: validateData
            })
        }

        const createUser = await Users.create({
            name,
            email,
            role: roleName != 'Reseller' ? 'vendor' : 'reseller',
            roleName: roleName,
            userId: req.userId,
            password: await bcrypt.hash(password, salt),
        })

        let dataSecret = {
            userId: roleName != 'Reseller' ? req.userId : createUser.id,
            name,
            email,
            mikrotikList: mikrotikList.toString(),
            role: roleName != 'Reseller' ? 'vendor' : 'reseller',
        }

        if (roleName != 'Reseller') {
            dataSecret['userChildId'] = createUser.id
        } else {
            const getVendor = await Vendor.findOne({
                where: {
                    vendorMikrotikId: Number(mikrotikList.toString())
                }
            })
            if (getVendor) {
                dataSecret['vendorId'] = getVendor.id
            }
        }

        const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);

        await Users.update({
            accessToken: accessToken
        }, {
            where: {
                id: createUser.id
            }
        })

        if (roleName == 'Full Admin') {
            permissions = permissions.concat(['user_management'])
        }

        await UserPermissions.create({
            whatsappNo: whatsappNo,
            name: permissions.length > 0 ? permissions.toString() : null,
            mikrotikAccessList: mikrotikList.toString(),
            userId: createUser.id
        })

        return res.json({
            success: true,
            message: "User berhasil di tambahkan"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError' || error['name'] === 'SequelizeUniqueConstraintError') {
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
                message: error['name'] == 'SequelizeUniqueConstraintError' ? 'SequelizeValidationError' : error['name'],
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


export const deleteUsers = async (req, res) => {
    const userIds = req.params.id
    try {
        await Users.destroy({
            where: {
                id: userIds
            }
        })

        return res.json({
            success: true,
            message: "User berhasil di hapus"
        })
    } catch (error) {
        return res.json({
            success: false,
            message: error.toString(),
        })
    }
}


export const updateUser = async (req, res) => {
    let validateData = []
    let userIds = req.params.id
    let { name, email, password, mikrotikList, permissions, roleName, whatsappNo } = req.body
    const salt = await bcrypt.genSalt();
    try {
        if (permissions.length == 0 && roleName != 'Reseller') {
            validateData.push({
                message: "Izin halaman wajib di pilih",
                path: 'permissions'
            })
        }

        if (!roleName) {
            validateData.push({
                message: "Role wajib di isi",
                path: 'roleName'
            })
        }

        if (mikrotikList.length == 0) {
            validateData.push({
                message: "Akses mikrotik belum di pilih",
                path: 'mikrotikList'
            })
        }

        const getUser = await Users.findByPk(userIds)
        await Users.build({ name, email }).validate()
        if (validateData.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'SequelizeValidationError',
                error: validateData
            })
        }

        let dataUpdate = {
            name,
            email,
            role: roleName != 'Reseller' ? 'vendor' : 'reseller',
            roleName: roleName,
        }

        let dataSecret = {
            userId: roleName != 'Reseller' ? req.userId : getUser.id,
            name,
            email,
            mikrotikList: mikrotikList.toString(),
            role: roleName != 'Reseller' ? 'vendor' : 'reseller',
        }

        if (roleName != 'Reseller') {
            dataSecret['userChildId'] = getUser.id
        } else {
            const getVendor = await Vendor.findOne({
                where: {
                    vendorMikrotikId: Number(mikrotikList.toString())
                }
            })
            if (getVendor) {
                dataSecret['vendorId'] = getVendor.id
            }
        }
        console.log(dataSecret,'ini data secret')
        const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);
        await Users.update({
            accessToken: accessToken,
        }, {
            where: {
                id: getUser.id
            }
        })

        if (password) {
            dataUpdate['password'] = await bcrypt.hash(password, salt)
        }

        // return res.json(getUser)

        const createUser = await Users.update(dataUpdate, {
            where: {
                id: userIds
            }
        })

        if (roleName == 'Full Admin') {
            permissions = permissions.concat(['user_management'])
        }

        await UserPermissions.update({
            whatsappNo: whatsappNo,
            name: permissions.length > 0 ? permissions.toString() : null,
            mikrotikAccessList: mikrotikList.toString(),
            userId: createUser.id
        }, {
            where: {
                userId: userIds
            }
        })

        return res.json({
            success: true,
            message: "User berhasil di ubah"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError' || error['name'] === 'SequelizeUniqueConstraintError') {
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
                message: error['name'] == 'SequelizeUniqueConstraintError' ? 'SequelizeValidationError' : error['name'],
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