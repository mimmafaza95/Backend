import jwt from "jsonwebtoken";
import OnlineUsers from "../helper/UserOnline.js";


export const RoleAdmin = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    try {
        if(token == null) return res.sendStatus(401);
        jwt.verify(token,process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
            if(err) return res.status(403).json(err);
            OnlineUsers.addUsers({
                id : Number(decoded.userId),
                time :new Date().getTime()
            })
            req['userId'] = decoded.userId
            req['name'] = decoded.name
            req['email'] = decoded.email
            if(decoded.role != 'admin') return res.status(403).json(err);
            next();
        })
    }catch(error){
        console.log(error)
        res.status(401).json(error);
    }
}