
import { RouterOSAPI } from 'node-routeros';
import VendorMikrotik from '../../models/VendorMikrotik.js';
import * as Sentry from "@sentry/node";
import { paramsLogins } from '../../helper/HelperAll.js';

export const generateNewVpn = async (req, res) => {
    try {
        await VendorMikrotik.update({
            accessType : 'public'
        },{
            where : {
                accessType : 'hotspot'
            }
        });
        return res.json({
            success: true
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