import * as Sentry from "@sentry/node"
import TaxModule from "../../models/TaxModule.js";
import TaxGroup from "../../models/TaxGroup.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import TaxGroupItems from "../../models/TaxGroupItems.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";

export const getTaxList = async (req, res) => {
    try {
        const taxData = await TaxGroup.findAll({
            include: [
                {
                    model: TaxGroupItems,
                    attributes: {
                        exclude: ['createdAt', 'updatedAt']
                    },
                    include: [
                        {
                            model: TaxModule,
                            attributes: {
                                exclude: ['createdAt', 'updatedAt']
                            },
                        }
                    ]
                }
            ]
        })

        return res.json({
            success: true,
            data: taxData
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

export const createTax = async (req, res) => {
    try {
        const { name, tax_group_items } = req.body
        // return res.json(req.body)
        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: Number(req.userId)
            }
        })
        
        let isActive = true
        const getTaxFirst = await TaxGroup.findOne({
            where: {
                companyInformationId: getCompany.id
            }
        })
        if (getTaxFirst) {
            isActive = false
        }

        const create = await TaxGroup.create({
            name,
            isActive: isActive,
            companyInformationId: getCompany.id
        })

        const dataItems = tax_group_items.map((item, i) => {
            return { ...item, taxGroupId: create.id, sequence: i }
        })

        await TaxGroupItems.bulkCreate(dataItems)

        const getTaxs = await TaxGroup.findOne({
            where: {
                id: create.id
            },
            include: [
                {
                    model: TaxGroupItems,
                }
            ]
        })

        return res.json({
            success: true,
            message: "Pengaturan Pajak Berhasil Di Ubah",
            data: getTaxs,
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        let validateData = []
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


export const updateTax = async (req, res) => {
    try {
        const { name, tax_group_items, isActive } = req.body
        const taxGroupId = Number(req.params.id)

        await TaxGroup.update({
            name,
            isActive
        }, {
            where: {
                id: taxGroupId
            }
        })

        await TaxGroupItems.destroy({
            where: {
                taxGroupId: taxGroupId
            }
        })

        const dataItems = tax_group_items.map((item, i) => {
            return { ...item, taxGroupId: taxGroupId, sequence: i }
        })
        // return res.json(dataItems)
        await TaxGroupItems.bulkCreate(dataItems)

        const getTaxs = await TaxGroup.findOne({
            where: {
                id: taxGroupId
            },
            include: [
                {
                    model: TaxGroupItems,
                }
            ]
        })

        return res.json({
            success: true,
            message: "Pengaturan Pajak Berhasil Di Ubah",
            data: getTaxs,
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        let validateData = []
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


export const deleteTax = async (req, res) => {
    try {
        await TaxGroup.destroy({
            where: {
                id: req.params.id
            }
        })
        return res.json({
            success: true,
            data: [],
            message: "Pengaturan Pajak Berhasil Di Hapus"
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