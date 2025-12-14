import { handleError } from "../../helper/HelperAll.js"
import ChartOfAccount from "../../models/ChartOfAccount.js"
import TaxModule from "../../models/TaxModule.js"

export const getTaxList = async (req, res) => {
    try {
        const taxData = await TaxModule.findAndCountAll({
            include: [
                {
                    model: ChartOfAccount,
                    as: 'expense_account',
                    attributes : ['id','accountNo','accountName','accountType','description']
                },
                {
                    model: ChartOfAccount,
                    as: 'liability_account',
                    attributes : ['id','accountNo','accountName','accountType','description']
                }
            ],
            order : [['id','DESC']]
        })

        return res.json({
            success: true,
            data: taxData
        })
    } catch (error) {
        return handleError(res, error);
    }
}

export const createTax = async (req, res) => {
    try {
        const {
            name,
            percentage,
            code,
            calculationType,
            formula,
            description,
            expenseCoaId,
            liabilityCoaId
        } = req.body

        await TaxModule.build({ name, code, percentage, calculationType, formula, description }).validate();

        const create = await TaxModule.create({
            name,
            percentage,
            code,
            calculationType,
            formula,
            description,
            expenseCoaId,
            liabilityCoaId
        })

        return res.json({
            success: true,
            message: "Pengaturan Pajak Berhasil Di buat",
            data: create,
        })
    } catch (error) {
        return handleError(res, error);
    }
}

export const updateTax = async (req, res) => {
    try {
        const taxId = req.params.id
        const {
            name,
            percentage,
            isActive,
            calculationType,
            formula,
            code,
            description,
            expenseCoaId,
            liabilityCoaId
        } = req.body

        await TaxModule.build({ name,code, percentage, calculationType, formula, description }).validate();

        await TaxModule.update({
            name,
            isActive,
            percentage,
            code,
            calculationType,
            formula,
            description,
            expenseCoaId,
            liabilityCoaId
        }, {
            where: {
                id: taxId
            }
        })

        const getTax = await TaxModule.findByPk(taxId)

        return res.json({
            success: true,
            message: "Pengaturan Pajak Berhasil Di Ubah",
            data: getTax,
        })
    } catch (error) {
        return handleError(res, error);
    }
}


export const deleteTax = async (req, res) => {
    try {
        const taxId = req.params.id

        const getTax = await TaxModule.findByPk(taxId)
        if(getTax){
            await TaxModule.destroy({
                where : {
                    id : taxId
                }
            })

            return res.json({
                success: true,
                message : "Pajak berhasil di hapus"
            })
        }else{
            return res.json({
                success: false,
                message : "Pajak tidak di temukan"
            })
        }
        
    } catch (error) {
        return handleError(res, error);
    }
}