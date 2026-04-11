import jwt from "jsonwebtoken";
import OnlineUsers from "../helper/UserOnline.js";

export const RoleAdmin = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  try {
    if (token == null) return res.sendStatus(401);
    jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, (err, decoded) => {
      if (err) return res.status(403).json(err);
      req["userId"] = decoded.userId;
      req["name"] = decoded.name;
      req["email"] = decoded.email;
      req["role"] = decoded.role;
      // Allow both admin and sales roles
      if (decoded.role !== "admin" && decoded.role !== "sales") {
        return res.status(403).json({ error: "Access denied. Role must be admin or sales." });
      }
      next();
    });
  } catch (error) {
    console.log(error);
    res.status(401).json(error);
  }
};
