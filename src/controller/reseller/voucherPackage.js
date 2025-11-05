import VendorPackage from "../../models/VendorPackage.js"
import { Op } from "sequelize"
import * as Sentry from "@sentry/node";

export const getPackageList = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = 10,
            search = '',
            type = null,
            packageType = null
        } = req.query

        let whereCondition = {
            vendorId: req.vendorId
        }

        // return res.json(req.vendorId)
        if (search) {
            whereCondition = {
                vendorId: req.vendorId,
                [Op.or]: {
                    name: {
                        [Op.like]: `%${search}%`
                    },
                    profile: {
                        [Op.like]: `%${search}%`
                    },
                    price: {
                        [Op.like]: `%${search}%`
                    },
                }
            }
        }

        if (packageType) {
            whereCondition['packageType'] = packageType
        }

        if (type) {
            whereCondition['type'] = type
        }

        let allWhere = {
            where: whereCondition,
            order: [['createdAt', 'DESC']],
        }

        if (page) {
            allWhere['limit'] = Number(pageSize)
            allWhere['offset'] = (Number(page) - 1) * Number(pageSize)
        }

        const paket = await VendorPackage.findAndCountAll(allWhere)

        return res.json({
            success: true,
            data: paket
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