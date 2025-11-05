import { RouterOSAPI } from 'node-routeros';
import VendorMikrotik from '../../models/VendorMikrotik.js';
import * as Sentry from "@sentry/node";
import { decryptData, paramsLogins, getDaysFromUptime } from '../../helper/HelperAll.js';


export const logActivityList = async (req, res) => {

    const getMikrotikConfig = await VendorMikrotik.findOne({
        where: {
            id: Number(req.query.mikrotikId)
        },
        raw: true,
        nest: true
    })

    if (getMikrotikConfig) {
        const clientMikrotik = new RouterOSAPI(paramsLogins(getMikrotikConfig));
        try {
            await clientMikrotik.connect()
            const getLog = await clientMikrotik.write('/log/print');
            return res.json({
                success: true,
                total: getLog.length,
                data: getLog
            })
        } catch (error) {
            await clientMikrotik.close()
            Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
            return res.json({
                success: false,
                data: [],
                message: error.toString()
            })
        } finally {
            await clientMikrotik.close()
        }
    } else {
        return res.json({
            success: false,
            data: {
                rows: [],
                count: 0
            },
            message: "Konfigurasi router belum di tambahkan"
        })
    }
}