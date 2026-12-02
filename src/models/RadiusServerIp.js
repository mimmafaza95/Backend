import db from "../config/database.js";
import { DataTypes } from "sequelize";

const RadiusServerIp = db.define(
  "radius_server_ip",
  {
    ip: { type: DataTypes.STRING, allowNull: false },
    isDefault: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    updatedBy: { type: DataTypes.INTEGER, allowNull: true },
  },
  { freezeTableName: true },
);

export default RadiusServerIp;
