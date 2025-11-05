import * as Sentry from "@sentry/node"
import VendorRadius from "../../models/VendorRadius.js"
import Vendor from "../../models/Vendor.js"
import VendorMikrotik from "../../models/VendorMikrotik.js"
import { decryptData } from "../../helper/HelperAll.js"

export const getRadius = async (req, res) => {
    try {

        const getVendor = await Vendor.findAll({
            where: {
                userId: req.userId
            },
            include: {
                model: VendorMikrotik
            }
        })

        const radius = await VendorRadius.findAll({
            include: {
                model: Vendor,
                attributes: ['id', 'name', 'vendorMikrotikId'],
                where: {
                    userId: req.userId
                },
                include: {
                    model: VendorMikrotik
                }
            },
        })

        let output = []
        for (let i = 0; i < getVendor.length; i++) {
            const element = getVendor[i];
            let find = radius.find(val => val.vendorId == element.id)
            if (find) {
                find.dataValues.vendor.dataValues.vendor_mikrotik.dataValues.host = decryptData(find.vendor.vendor_mikrotik.host)
                find.dataValues.vendor.dataValues.vendor_mikrotik.dataValues.port = decryptData(find.vendor.vendor_mikrotik.port)
                output.push(find)
            } else {
                output.push({
                    "id": null,
                    "serverName": null,
                    "mikrotikIp": null,
                    "secret": null,
                    "createdAt": null,
                    "updatedAt": null,
                    "vendorId": null,
                    "vendor": {
                        "id": element.id,
                        "name": element.name,
                        "vendorMikrotikId": element.vendorMikrotikId,
                        "vendor_mikrotik": {
                            "id": element.vendor_mikrotik.id,
                            "host": decryptData(element.vendor_mikrotik.host),
                            "ip": decryptData(element.vendor_mikrotik.ip),
                            "port": decryptData(element.vendor_mikrotik.port),
                            "accessType": element.vendor_mikrotik.accessType
                        }
                    }
                })
            }
        }

        return res.json({
            success: true,
            data: output
        })
    } catch (error) {
        console.log(error)
        Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
        return res.status(500).json({
            success: false,
            message: error.toString()
        })
    }
}


export const saveRadius = async (req, res) => {
    try {
        const { serverName, mikrotikIp, vendorId, secret } = req.body
        const cekRadius = await VendorRadius.findOne({
            where: {
                vendorId: req.body.vendorId
            }
        })

        if (cekRadius) {
            await VendorRadius.update({
                mikrotikIp,
                serverName,
                secret
            }, {
                where: {
                    vendorId: vendorId
                }
            })
        } else {
            await VendorRadius.create({
                serverName,
                vendorId,
                mikrotikIp,
                secret
            })
        }
        return res.json({
            success: true,
            message: "Server radius berhasil di buat"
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