
export const RoleVendor = (req, res, next) => {
    try {
        if(req.role != 'vendor') return res.status(400).json({
            success : false,
            message : 'Forbidden'
        });
        next();
    }catch(error){
        console.log(error)
        res.status(401).json(error);
    }
}