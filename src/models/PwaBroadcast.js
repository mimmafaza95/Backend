import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import Users from "./Users.js";
import CompanyInformation from "./CompanyInformation.js";

const PwaBroadcast = db.define(
  "pwa_broadcast",
  {
    title: {
      type: DataTypes.STRING,
      allowNull: true,
      validate: {
        notEmpty: {
          msg: "Judul wajib di isi",
        },
      },
    },
    memberListId: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    targetAll: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    message: {
      type: DataTypes.TEXT("long"),
      validate: {
        notEmpty: {
          msg: "Isi pesan wajib di isi",
        },
      },
    },
  },
  {
    freezeTableName: true,
  },
);

PwaBroadcast.belongsTo(CompanyInformation, { onDelete: "CASCADE" });
PwaBroadcast.belongsTo(Vendor, { onDelete: "CASCADE" });
PwaBroadcast.belongsTo(Users, { onDelete: "CASCADE" });

Vendor.hasMany(PwaBroadcast);
Users.hasMany(PwaBroadcast);

export default PwaBroadcast;
