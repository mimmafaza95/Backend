import TaxModule from "../../models/TaxModule.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import { handleError } from "../../helper/HelperAll.js";
import TaxMasters from "../../models/TaxModule.js";

export const getTaxList = async (req, res) => {
    try {
        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })
        const getTaxList = await TaxMasters.findAll({
            where: {
                companyInformationId: getCompany.id
            }
        })
        return res.json({
            success: true,
            data: getTaxList
        })
    } catch (error) {
        return handleError(res, error)
    }
}


export const createTax = async (req, res) => {
    try {
        let {
            description,
            percentage,
            isBhpUso,
            bhpPercentage,
            usoPercentage,
            showBhpUso,
            isActive
        } = req.body
        
        // return res.json(req.body)
        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })

        if (isBhpUso) {
            if (!bhpPercentage || !usoPercentage) {
                return res.status(400).json({
                    success: false,
                    message: "Persentasi BHP atau USO wajib di isi"
                })
            }
        } else {
            bhpPercentage = null
            usoPercentage = null
            showBhpUso = false
        }

        const createTax = await TaxMasters.create({
            description,
            percentage,
            isBhpUso,
            bhpPercentage,
            usoPercentage,
            showBhpUso,
            isActive,
            companyInformationId: getCompany.id
        })

        return res.json({
            success: true,
            message: "Pengaturan Pajak Berhasil Di Buat",
            data: createTax,
        })
    } catch (error) {
        return handleError(res, error)
    }
}


export const updateTax = async (req, res) => {
    try {
        let {
            description,
            percentage,
            isBhpUso,
            bhpPercentage,
            usoPercentage,
            showBhpUso,
            isActive
        } = req.body

        const taxMasterId = req.params.id
        const getCompany = await CompanyInformation.findOne({
            where: {
                userId: req.userId
            }
        })

        if (isBhpUso) {
            if (!bhpPercentage || !usoPercentage) {
                return res.status(400).json({
                    success: false,
                    message: "Persentasi BHP atau USO wajib di isi"
                })
            }
        } else {
            bhpPercentage = null
            usoPercentage = null
            showBhpUso = false
        }

        await TaxMasters.update({
            description,
            percentage,
            isBhpUso,
            bhpPercentage,
            usoPercentage,
            showBhpUso,
            isActive,
            companyInformationId: getCompany.id
        }, {
            where: {
                id: Number(taxMasterId)
            }
        })

        const getTax = await TaxMasters.findByPk(taxMasterId)
        return res.json({
            success: true,
            message: "Pengaturan Pajak Berhasil Di Ubah",
            data: getTax,
        })
    } catch (error) {
        return handleError(res, error)
    }
}


export const deleteTax = async (req, res) => {
    try {
        await TaxMasters.destroy({
            where: {
                id: req.params.id
            }
        })
        
        return res.json({
            success: true,
            message: "Pengaturan Pajak Berhasil Di Hapus"
        })
    } catch (error) {
        return handleError(res, error)
    }
}


export const getTaxModule = async (req, res) => {
    try {
        const getAllTaxModule = await TaxModule.findAll({
            attributes: {
                exclude: ['createdAt', 'updatedAt']
            }
        })

        return res.json({
            success: true,
            data: getAllTaxModule
        })
    } catch (error) {
        return handleError(res, error)
    }
}