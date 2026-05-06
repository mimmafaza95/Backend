import jwt from "jsonwebtoken";
import OnlineUsers from "../helper/UserOnline.js";

export const verifyToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  try {
    if (token == null) return res.sendStatus(401);
    jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
      if (err) {
        if (err.name === "TokenExpiredError") {
          return res.status(403).json({
            success: false,
            message: "Token telah kadaluarsa",
            expired: true,
          });
        }
        return res
          .status(403)
          .json({ success: false, message: "Token tidak valid" });
      }
      req.email = decoded.email;
      req.userId = decoded.userId;
      req.role = decoded.role;
      req.roleName = decoded.roleName ?? null;
      req.regionAccessList = decoded.regionAccessList ?? null;
      req.memberId = decoded["memberId"] ?? null;
      req.userChildId = decoded["userChildId"] ?? null;
      req.vendorId = decoded["vendorId"] ?? null;
      req.vendorCode = decoded["vendorCode"] ?? null;
      next();
    });
  } catch (error) {
    console.log(error);
    res.status(401).json(error);
  }
};
