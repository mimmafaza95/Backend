import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const CompanyInformation = db.define(
  "company_information",
  {
    vendorCode: {
      type: DataTypes.STRING,
    },
    name: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Nama bisnis wajib di isi",
        },
      },
    },
    slogan: {
      type: DataTypes.STRING,
    },
    email: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Email wajib di isi",
        },
        isEmail: {
          msg: "Email tidak valid",
        },
      },
    },
    whatsappNo: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Nomor whatsapp wajib di isi",
        },
      },
    },
    timeZone: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Zona waktu wajib di isi",
        },
      },
    },
    address: {
      type: DataTypes.TEXT("long"),
      validate: {
        notEmpty: {
          msg: "Alamat bisnis wajib di isi",
        },
      },
    },
    status: {
      type: DataTypes.INTEGER,
    },
    encryptCallback: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    vendorLogo: {
      type: DataTypes.TEXT("long"),
    },
    shopDescription: {
      type: DataTypes.TEXT("long"),
    },
    bannerImage: {
      type: DataTypes.TEXT("long"),
    },
    layoutSettings: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    registerFormConfig: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    wa_balance: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0.00
    },
    ispId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

CompanyInformation.belongsTo(Users, { onDelete: "cascade" });
Users.hasOne(CompanyInformation);

CompanyInformation.belongsTo(Users, { as: "isp", foreignKey: "ispId", onDelete: "SET NULL" });
Users.hasMany(CompanyInformation, { as: "mitra", foreignKey: "ispId" });

export default CompanyInformation;
