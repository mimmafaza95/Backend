import { Op, Sequelize } from "sequelize"
import CompanyInformation from "../../models/CompanyInformation.js"
import VendorRegion from "../../models/VendorRegion.js"
import * as Sentry from "@sentry/node"
import Member from "../../models/Member.js"

export const getRegionList = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = '',
            orderBy = 'createdAt',
            sortBy = 'DESC'
        } = req.query

        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })

        let whereCondition = {
            companyInformationId: getCompany.id
        }

        if (search) {
            whereCondition = {
                companyInformationId: getCompany.id,
                [Op.or]: {
                    name: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        let allWhere = {
            where: whereCondition,
            order: [[orderBy, sortBy]],
            attributes: [
                'id',
                'name',
                'companyInformationId',
                'createdAt',
                'updatedAt',
                [
                    Sequelize.literal(
                        '(SELECT COUNT(*) FROM member WHERE member.vendorRegionId = vendor_region.id)'
                    ),
                    'totalMember'
                ]
            ],
        }

        if (page) {
            allWhere['limit'] = Number(pageSize)
            allWhere['offset'] = (Number(page) - 1) * Number(pageSize)
        }

        const data = await VendorRegion.findAndCountAll({
            ...allWhere,
            logging: console.log
        });

        return res.json({
            success: true,
            data
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(401).json({
            success: false,
            message: error.toString()
        })
    }
}


export const createRegion = async (req, res) => {
    const { name } = req.body
    try {
        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })

        const checkRegion = await VendorRegion.findOne({
            where: {
                name: name,
                companyInformationId: getCompany.id
            }
        })

        if (checkRegion) {
            return res.status(400).json({
                success: false,
                message: "SequelizeValidationError",
                error: [
                    {
                        path: 'name',
                        message: `Wilayah dengan nama ${name} sudah terdaftar`
                    }
                ]
            })
        }

        await VendorRegion.build({ name }).validate()

        const create = await VendorRegion.create({
            name: name,
            companyInformationId: getCompany.id
        })

        return res.json({
            success: true,
            message: "Wilayah berhasil di buat",
            data: create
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
                        message: item.message,
                        path: item.path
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



export const updateRegion = async (req, res) => {
    const { name } = req.body
    const regionId = req.params.id
    try {
        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })

        const getRegion = await VendorRegion.findByPk(regionId)
        if (!getRegion) {
            return res.status(400).json({
                success: false,
                message: "Wilayah tidak di temukan"
            })
        }

        const checkRegion = await VendorRegion.findOne({
            where: {
                name: name,
                id: {
                    [Op.not]: Number(regionId)
                },
                companyInformationId: getCompany.id
            }
        })

        if (checkRegion) {
            return res.status(400).json({
                success: false,
                message: "SequelizeValidationError",
                error: [
                    {
                        path: 'name',
                        message: `Wilayah dengan nama ${name} sudah terdaftar`
                    }
                ]
            })
        }

        await VendorRegion.build({ name }).validate()
        await VendorRegion.update({ name }, {
            where: {
                id: regionId
            }
        })

        return res.json({
            success: true,
            message: "Wilayah berhasil di ubah."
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
                        message: item.message,
                        path: item.path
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


export const deleteRegion = async (req, res) => {
    try {
        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })

        await VendorRegion.destroy({
            where: {
                id: req.params.id,
                companyInformationId: getCompany.id
            }
        })

        return res.json({
            success: true,
            message: "Wilayah berhasil di hapus"
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(401).json({
            success: false,
            message: error.toString()
        })
    }
}