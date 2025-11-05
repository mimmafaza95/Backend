import * as Sentry from "@sentry/node"
import Member from "../../models/Member.js"
import { decryptData } from "../../helper/HelperAll.js"
import VendorMikrotik from "../../models/VendorMikrotik.js"
import Vendor from "../../models/Vendor.js"
import { RouterOSAPI } from 'node-routeros';

export const resetPasswordWifi = async (req, res) => {
    const { username, password } = req.body
    let validateData = []
    const getMikrotikConfig = await VendorMikrotik.findOne({
        include: {
            model: Vendor,
            where: {
                id: req.vendorId,
                status: 1
            },
            attributes: ['id'],
            required: true
        },
        raw: true,
        nest: true
    })
    // return res.json(getMikrotikConfig)
    if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });
        try {
            const getMember = await Member.findByPk(req.memberId)
            await Member.build({ username, password }).validate()
            await clientMikrotik.connect();
            await clientMikrotik.write('/ip/hotspot/user/set', [
                `=numbers=${getMember.hotspotId}`,
                `=name=${username}`,
                `=password=${password}`
            ])

            await Member.update({
                username : username,
                password: password
            },{
                where : {
                    id : req.memberId
                }
            })

            return res.json({
                success: true,
                message : "Password berhasil di ubah"
            })
        } catch (error) {
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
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
    } else {
        return res.json({
            success: false,
            message: "Server tidak di temukan"
        })
    }
}