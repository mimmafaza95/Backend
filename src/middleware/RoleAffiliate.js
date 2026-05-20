
export const RoleAffiliate = (req, res, next) => {
    try {
        if (req.userChildId) {
            return res.status(400).json({
                success: false,
                message: 'Forbidden: Sub-accounts cannot access affiliate features'
            });
        }
        if (req.role !== 'affiliate' && req.role !== 'reseller' && req.role !== 'vendor') {
            return res.status(400).json({
                success: false,
                message: 'Forbidden'
            });
        }
        next();
    } catch(error) {
        console.log(error)
        res.status(401).json(error);
    }
}

