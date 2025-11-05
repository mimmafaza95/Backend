import { cekPackagesVendors } from "../../helper/HelperAll.js";
import VendorBilling from "../../models/VendorBilling.js"
import VendorSmtp from "../../models/VendorSmtp.js"
import * as Sentry from "@sentry/node";

export const getSmtpConfig = async(req, res) => {
    try {
        const { field } = req.query
        let whereCondition = {
            where : {
                userId : req.userId
            },
            order : [['createdAt','DESC']],
        }

        if(field){
            whereCondition['attributes'] = field.split(',')
        }

        const smtp = await VendorSmtp.findAll(whereCondition)
        return res.json({
            success : true,
            data : smtp,
            message : 'Success get data'
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            succes : false,
            message : error.toString()
        })
    }
}


export const createSmtp = async(req, res) => {
    const { name , host , email  , password , port , security , isDefault } = req.body
    try {
        const cekPermission = await cekPackagesVendors({
            userId: req.userId,
            name: 'smtp_cerate'
        })

        if (!cekPermission.success) {
            return res.json({
                success: cekPermission.success,
                message: cekPermission.message
            })
        }
        const createSmtp = await VendorSmtp.create({
            name : name,
            host : host,
            port : port,
            email : email,
            security : security,
            password : password,
            isDefault : isDefault,
            userId : req.userId
        })

        if(isDefault){
            await VendorBilling.update({
                vendorSmtpId : createSmtp.id
            },{
                where : {
                    userId : req.userId
                }
            })
        }
        
        return res.status(201).json({
            success : true,
            message : "Successfully created"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: error.errors.map(item => {
                    return {
                        message : item.message,
                        path : item.path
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


export const updateSmtp = async(req, res) => {
    const { name , host , email  , password , port , security , isDefault } = req.body
    const smtpId = req.params.id
    try {
        await VendorSmtp.build({name ,port ,host,email,password}).validate();
       
        await VendorSmtp.update({
            name : name,
            port : port,
            host : host,
            security : security,
            email : email,
            password : password,
            isDefault : false
        },{
            where : {
                id : smtpId
            }
        })

        return res.status(201).json({
            success : true,
            message : "SMTP berhasil di ubah"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        if (error['name'] === 'SequelizeValidationError') {
            return res.status(400).json({
                success: false,
                message: error['name'],
                error: error.errors
            })
        } else {
            return res.status(400).json({
                success: false,
                message: error.toString(),
            })
        }
    }
}

export const deleteSmtp = async(req, res) => {
    try {
        const idSmtp = req.params.id
        await VendorSmtp.destroy({
            where : {
                id : Number(idSmtp)
            }
        })

        return res.json({
            success : true,
            message : "Data berhasil di hapus"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(400).json({
            success: false,
            message: error.toString(),
        })
    }
}