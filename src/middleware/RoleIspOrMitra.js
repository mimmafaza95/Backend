import jwt from "jsonwebtoken";

export const RoleIspOrMitra = (req, res, next) => {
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
      if (decoded.role !== "isp" && decoded.role !== "vendor") {
        return res.status(403).json({ error: "Access denied. Role must be isp or vendor." });
      }
      next();
    });
  } catch (error) {
    res.status(401).json(error);
  }
};
