import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";
import VendorMikrotik from "./VendorMikrotik.js";
import WhatsappModule from "./WhatsappModule.js";
import CompanyInformation from "./CompanyInformation.js";

const Vendor = db.define(
  "vendor",
  {
    vendorCode: {
      type: DataTypes.STRING,
    },
    name: {
      type: DataTypes.STRING,
    },
    email: {
      type: DataTypes.STRING,
    },
    whatsappNo: {
      type: DataTypes.STRING,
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
    },
    status: {
      type: DataTypes.INTEGER,
    },
    vendorLogo: {
      type: DataTypes.TEXT("long"),
    },
    balance: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    balance_pending: {
      type: DataTypes.DOUBLE,
      defaultValue: 0,
    },
    sessionToken: {
      type: DataTypes.TEXT("long"),
    },
    shopDescription: {
      type: DataTypes.TEXT("long"),
    },
    bannerImage: {
      type: DataTypes.TEXT("long"),
    },
  },
  {
    freezeTableName: true,
  },
);

Vendor.belongsTo(CompanyInformation, { onDelete: "CASCADE" });
CompanyInformation.hasMany(Vendor, { as: "vendors", foreignKey: "companyInformationId" });
Vendor.belongsTo(Users, { onDelete: "cascade" });
Users.hasMany(Vendor);
Vendor.belongsTo(VendorMikrotik, { onDelete: "SET NULL" });
VendorMikrotik.hasOne(Vendor);
Vendor.belongsTo(WhatsappModule, { onDelete: "SET NULL" });

export default Vendor;
