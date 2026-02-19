import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";
import Users from "./Users.js";

const Role = db.define(
  "roles",
  {
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        notEmpty: {
          msg: "Nama role wajib di isi",
        },
      },
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    permissions: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    companyId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    isSystem: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      comment: "Flag untuk system default roles (tidak bisa dihapus)",
    },
  },
  {
    freezeTableName: true,
    paranoid: true,
  },
);

Role.belongsTo(CompanyInformation, {
  foreignKey: "companyId",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
CompanyInformation.hasMany(Role, { foreignKey: "companyId" });

Role.belongsTo(Users, {
  foreignKey: "createdBy",
  onDelete: "SET NULL",
  onUpdate: "CASCADE",
});
Users.hasMany(Role, { foreignKey: "createdBy" });

export default Role;
