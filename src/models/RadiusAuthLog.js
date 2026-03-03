import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";

const RadiusAuthLog = db.define(
  "radius_auth_log",
  {
    username: {
      type: DataTypes.STRING,
    },
    status: {
      type: DataTypes.STRING, // 'Accept' or 'Reject'
    },
    reason: {
      type: DataTypes.STRING,
    },
    nasIp: {
      type: DataTypes.STRING,
    },
    callingStationId: {
      type: DataTypes.STRING, // MAC Address
    },
    authType: {
      type: DataTypes.STRING, // PAP, CHAP, MS-CHAPv2
    },
  },
  {
    freezeTableName: true,
  },
);

RadiusAuthLog.belongsTo(Vendor, { onDelete: "CASCADE" });
Vendor.hasMany(RadiusAuthLog);

export default RadiusAuthLog;
