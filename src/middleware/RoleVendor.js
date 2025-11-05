import { decryptSession } from "../helper/HelperAll.js";

export const RoleVendor = (req, res, next) => {
    // const routerSession = req.headers['session'];
    try {
        if(req.role != 'vendor') return res.status(400).json({
            success : false,
            message : 'Forbidden'
        });
        // let decodeVendor = JSON.parse(decryptSession(routerSession))
        // if(decodeVendor){
        //     console.log(decodeVendor,'lala')
        //     req.mikrotikId = decodeVendor['mikrotikId']
        //     req.vendorId = decodeVendor['vendorId']
        // }else{
        //     return res.status(403).json({
        //         success : false,
        //         message : 'Session not found'
        //     });
        // }
        next();
    }catch(error){
        console.log(error)
        res.status(401).json(error);
    }
}