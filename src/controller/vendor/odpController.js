import { Op } from "sequelize"
import VendorOdp from "../../models/vendorOdp.js"
import * as Sentry from "@sentry/node";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { deleteFileFromFirebase, uploadFileFireBase } from "../../config/FireBaseStorage.js";
import Vendor from "../../models/Vendor.js";
import UserPermissions from "../../models/UserPermissions.js";

export const getListODp = async (req, res) => {
    try {
        const {
            page = null,
            pageSize = null,
            search = null,
            field = null,
            mikrotikId = null
        } = req.query

        const getPermission = await UserPermissions.findOne({
            where: {
                userId: req?.['userChildId'] ? req.userChildId : req.userId
            }
        })

        let whereMikrotik = {
        }

        if (mikrotikId) {
            whereMikrotik['vendorMikrotikId'] = mikrotikId
        }else{
            whereMikrotik['vendorMikrotikId'] = {
                [Op.in]: getPermission.mikrotikAccessList ? getPermission.mikrotikAccessList.split(',').map(item => Number(item)) : [0]
            }
        }

        let whereCondition = {
            where: whereMikrotik,
            order: [['createdAt', 'DESC']],
            include: [
                {
                    model: Member,
                    attributes: ['customerCode','latitude','longitude','imageHome','username','memberType','vendorId','isolir','isConnected'],
                    required: false,
                    include: {
                        model: Users,
                        attributes: ['name', 'email', 'imageProfile'],
                        required: false
                    }
                },
                {
                    model: VendorMikrotik,
                }
            ]
        }

        if (field) {
            whereCondition['attributes'] = field.split(',')
        }

        if (search) {
            whereCondition['where'] = {
                [Op.or]: {
                    name: {
                        [Op.like]: `%${search}%`
                    },
                    totalPort: {
                        [Op.like]: `%${search}%`
                    },
                    portUsed: {
                        [Op.like]: `%${search}%`
                    }
                }
            }
        }
        let data = {
            rows: []
        }

        if (pageSize) {
            data['count'] = await VendorOdp.count({
                where : whereMikrotik
            })
            whereCondition.limit = Number(pageSize)
            whereCondition.offset = (Number(page) - 1) * Number(pageSize)
            data['rows'] = await VendorOdp.findAll(whereCondition)
        } else {
            data['rows'] = await VendorOdp.findAll(whereCondition)
        }

        return res.json({
            success: true,
            data: data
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


export const createOdp = async (req, res) => {
    try {
        const { name, totalPort, portUsed, latitude, longitude, mikrotikId, type , vendorOdpId} = req.body
        const files = req.files || {};
        const { imageOdpFile } = files;
        // return res.json(req.files)
        await VendorOdp.build({ name, totalPort, vendorMikrotikId: mikrotikId }).validate()

        let dataCreate = {
            name,
            totalPort,
            portUsed,
            portAvailable: totalPort - portUsed,
            latitude,
            longitude,
            type,
            vendorOdpId : vendorOdpId ? Number(vendorOdpId) : null,
            vendorMikrotikId: mikrotikId
        }

        if (imageOdpFile) {
            const times = new Date().getTime();
            let mimes = imageOdpFile.mimetype.split('/')[1]
            const uploads = await uploadFileFireBase(imageOdpFile.tempFilePath, `image-odp/${times}.${mimes}`)
            console.log(uploads, 'hasil uploads')
            if (uploads.success) {
                dataCreate['imageOdp'] = uploads.url
            }
        }

        await VendorOdp.create(dataCreate)

        return res.json({
            success: true,
            message: "ODP berhasil di tambahkan"
        })
    } catch (error) {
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


export const updateOdp = async (req, res) => {
    try {
        const odpId = req.params.id
        const { name, totalPort = 0, portUsed = 0, vendorId, imageOdp, latitude, longitude, mikrotikId , type , vendorOdpId = null} = req.body
        const files = req.files || {};
        const { imageOdpFile } = files;

        let portAvailable = totalPort - portUsed
        const getOdp = await VendorOdp.findByPk(Number(odpId))
        await VendorOdp.build({ name, totalPort, vendorMikrotikId: mikrotikId }).validate()

        let dataUdate = {
            name,
            totalPort,
            portUsed,
            portAvailable,
            vendorId,
            imageOdp,
            latitude,
            longitude,
            type,
            vendorOdpId : vendorOdpId ? Number(vendorOdpId) : null,
            vendorMikrotikId: mikrotikId
        }

        if (imageOdpFile) {
            if (getOdp.imageOdp && getOdp.imageOdp.includes('firebasestorage')) {
                let files = getOdp.imageOdp.split('/')[5]
                await deleteFileFromFirebase(`image-odp/${files.split('?')[0]}`)
            }

            const times = new Date().getTime();
            let mimes = imageOdpFile.mimetype.split('/')[1]
            const uploads = await uploadFileFireBase(imageOdpFile.tempFilePath, `image-odp/${times}.${mimes}`)
            if (uploads.success) {
                dataUdate['imageOdp'] = uploads.url
            }
        }

        await VendorOdp.update(dataUdate, {
            where: {
                id: odpId
            }
        })

        return res.json({
            success: true,
            message: "ODP berhasil di ubah"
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


export const deleteOdp = async (req, res) => {
    try {
        const odpId = req.params.id

        await VendorOdp.destroy({
            where: {
                id: odpId
            }
        })
        return res.json({
            success: true,
            message: "ODP berhasil di hapus"
        })
    } catch (error) {
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.json({
            success: false,
            error: error.toString()
        })
    }
}