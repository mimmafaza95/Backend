import jwt from "jsonwebtoken";
import Users from "../models/Users.js";

export const RoleIsp = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (token == null) return res.sendStatus(401);
  jwt.verify(token, process.env.ACCESS_TOKEN_SECRET, async (err, decoded) => {
    if (err) return res.status(403).json(err);
    req["userId"] = decoded.userId;
    req["name"] = decoded.name;
    req["email"] = decoded.email;
    req["role"] = decoded.role;
    if (decoded.userChildId) req["userChildId"] = decoded.userChildId;

    // Owner ISP (role isp) selalu boleh.
    if (decoded.role === "isp") return next();

    // Sub-akun (staff) milik owner ISP: role vendor + punya userChildId,
    // dan akun induknya (userId) adalah ISP.
    if (decoded.role === "vendor" && decoded.userChildId) {
      const parent = await Users.findOne({
        where: { id: decoded.userId, role: "isp" },
        attributes: ["id"],
      });
      if (parent) return next();
    }

    return res.status(403).json({ error: "Access denied. Role must be isp." });
  });
};
