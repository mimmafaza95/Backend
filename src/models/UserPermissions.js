import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const UserPermissions = db.define(
  "user_permissions",
  {
    name: {
      type: DataTypes.TEXT("long"),
    },
    mikrotikAccessList: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Akses mikrotik wajib di isi",
        },
      },
    },
    whatsappNo: {
      type: DataTypes.STRING,
    },
    regionAccessList: {
      type: DataTypes.TEXT,
    },
    salaryType: {
      type: DataTypes.ENUM("fixed", "commission"),
      defaultValue: "commission",
    },
    feeAmount: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    canSendWa: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
  },
  {
    freezeTableName: true,
  },
);

UserPermissions.belongsTo(Users, { onDelete: "CASCADE" });
Users.hasOne(UserPermissions);
export default UserPermissions;
