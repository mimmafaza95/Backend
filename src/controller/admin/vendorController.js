import * as Sentry from "@sentry/node"
import Vendor from "../../models/Vendor.js"
import Users from "../../models/Users.js"
import { Op, where } from "sequelize"
import VendorSubscription from "../../models/VendorSubscription.js"
import Package from "../../models/Package.js"
import Member from "../../models/Member.js"
import Hashids from 'hashids';
import UserPermissions from "../../models/UserPermissions.js"
import bcrypt from "bcryptjs";
import RekeningVendor from "../../models/RekeningVendor.js"
import CompanyInformation from "../../models/CompanyInformation.js"
const hashids = new Hashids('wikuHash', 6)

export const listVendor = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = null,
        } = req.query

        
        let wherePackage = {}

        if (req.query?.['package']) {
            wherePackage = {
                packageId: Number(req.query['package']) || null
            }
        }

        let whereCondition = {
            where: {
                role: 'vendor',
                userId: null
            },
            include: [
            {
                model: CompanyInformation
            },
            {
                model: Vendor,
                attributes: ['name', 'id', 'email', 'vendorLogo', 'status', 'whatsappNo']
            }, {
                model: VendorSubscription,
                required: true,
                where: wherePackage,
                attributes: ['id', 'status', 'paymentStatus','packageId','endDate'],
                include: {
                    model: Package,
                    required: false,
                    attributes: ['name', 'id', 'slug'],
                }
            }, {
                model: RekeningVendor,
                attributes: ['id', 'balance']
            }],
            attributes: ['id', 'name', 'email', 'verifiedAt', 'imageProfile', 'createdAt', 'role'],
            order: [['createdAt', 'DESC']],
        }
        // return res.json(req.query?.['package'])


        if (page) {
            whereCondition['limit'] = Number(pageSize)
            whereCondition['offset'] = (Number(page) - 1) * Number(pageSize)
        }

        if (search) {
            whereCondition['where'] = {
                role: 'vendor',
                userId: null,
                [Op.or]: {
                    name: {
                        [Op.like]: `%${search}%`
                    },
                    email: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }
        const countVendor = await Users.count({
            where: whereCondition.where
        })

        let data = await Users.findAll(whereCondition)
        for (let i = 0; i < data.length; i++) {
            const userDetial = data[i];
            let countMember = await Member.count({
                include: {
                    model: Vendor,
                    where: {
                        userId: userDetial.id
                    }
                }
            })

            data[i].dataValues['totalCustomer'] = countMember
        }
        return res.json({
            success: true,
            data: {
                rows: data,
                count: countVendor
            },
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



export const vendorDetail = async (req, res) => {
    const userId = hashids.decode(req.params.id)
    try {
        const users = await Users.findOne({
            where: {
                id: userId
            },
            attributes: ['id', 'name', 'email', 'verifiedAt', 'imageProfile'],
            include: [
                {
                    model: Vendor,
                },
                {
                    model: VendorSubscription,
                    include: {
                        model: Package
                    }
                },
                {
                    model: UserPermissions,
                    attributes: ['name', 'id', 'mikrotikAccessList', 'whatsappNo']
                },
                {
                    model: RekeningVendor
                }
            ]
        })

        const countMember = await Member.count({
            include: {
                model: Vendor,
                where: {
                    userId: users.id
                }
            }
        })

        if (users.user_permission) {
            users.user_permission.dataValues['name'] = users.user_permission.name.split(',')
        }

        return res.json({
            success: true,
            data: users,
            countMember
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


export const updateVendorProfile = async (req, res) => {
    try {
        const salt = await bcrypt.genSalt()
        const userId = req.params.id
        const { name, email, password = null } = req.body

        let bodyForm = {
            name,
            email
        }

        if (password) {
            bodyForm['password'] = await bcrypt.hash(password, salt)
        }

        await Users.update(bodyForm, {
            where: {
                id: userId
            }
        })

        return res.json({
            success: true,
            message: "User barhasil di ubah"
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


export const updatePackageVendor = async (req, res) => {
    const userId = req.params.id
    try {
        // return res.json(req.body)
        await VendorSubscription.update(req.body, {
            where: {
                userId: userId
            }
        })
        return res.json({
            success: true,
            message: 'Paket berhasil di ubah'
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

export const updatePermissions = async (req, res) => {
    const userId = req.params.id
    let { permission } = req.body
    try {
        await UserPermissions.update({
            name: permission.toString()
        }, {
            where: {
                userId: userId
            }
        })

        return res.json({
            success: true,
            message: "Permission berhasil di ubah"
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

export const deleteUser = async (req, res) => {
    try {
        const userId = req.params.id
        await Users.destroy({
            where: {
                id: userId
            }
        })
        return res.json({
            success: true,
            data: "Data berhasil di hapus"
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

