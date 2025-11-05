import * as Sentry from "@sentry/node"
import Member from "../../models/Member.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { RouterOSAPI } from 'node-routeros';
import { decryptData } from "../../helper/HelperAll.js";

export const getUserList = async (req, res) => {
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
    });

    if (getMikrotikConfig) {
        const getMember = await Member.findOne({
            where: {
                userId: req.userId
            }
        })

        const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true
        });

        try {
            let output = []
            await clientMikrotik.connect();
            if (!getMember.useRadius) {
                if (getMember.memberType == 'hotspot') {
                    output = await clientMikrotik.write('/ip/hotspot/user/print',
                        [`?name=${getMember.username}`]
                    );
                }

                if (getMember.memberType == 'ppoe') {
                    output = await clientMikrotik.write('/ppp/secret/print',
                        [`?name=${getMember.username}`]
                    );
                }

                if (getMember.memberType == 'static') {
                    output = await clientMikrotik.write('/ip/arp/print',
                        [`?address=${getMember.username}`]
                    );
                }
            }
            return res.json({
                success: true,
                data: output,
                memberType : getMember.memberType
            })
        } catch (error) {
            console.log(error)
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            return res.json({
                success: false,
                message: error.toString() || "Server bermasalah"
            })
        } finally {
            await clientMikrotik.close()
        }
    } else {
        return res.json({
            success: false,
            message: "Server tidak di temukan"
        })
    }
}