import jwt from "jsonwebtoken";
import OnlineUsers from "../helper/UserOnline.js";

export const RoleMember = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    try {
        if (token == null) return res.sendStatus(401);
        jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
            if (err) return res.status(403).json(err);
            if (decoded.role != 'member') return res.status(400).json(err);
            OnlineUsers.addUsers({
                id : Number(decoded.userId),
                time : new Date().getTime()
            })
            req.email = decoded.email;
            req.userId = decoded.userId;
            req.role = decoded.role
            req.memberId = decoded['memberId'] ?? null
            req.vendorId = decoded['vendorId'] ?? null
            next();
        })
    } catch (error) {
        console.log(error)
        res.status(401).json(err);
    }
}