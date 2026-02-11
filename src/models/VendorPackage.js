import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import CompanyInformation from "./CompanyInformation.js";

const VendorPackage = db.define(
  "vendor_package",
  {
    name: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Nama paket wajib di isi",
        },
      },
    },
    profileId: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Profil paket wajib di isi",
        },
      },
    },
    profile: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Profil paket wajib di isi",
        },
      },
    },
    price: {
      type: DataTypes.FLOAT,
      validate: {
        notEmpty: {
          msg: "Harap tentukan harga",
        },
      },
    },
    rateLimit: {
      type: DataTypes.STRING,
    },
    sessionTimeout: {
      type: DataTypes.STRING,
    },
    packageType: {
      type: DataTypes.STRING,
    },
    type: {
      type: DataTypes.STRING,
    },
    resellerPrice: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
  },
  {
    freezeTableName: true,
  },
);

VendorPackage.belongsTo(Vendor, { onDelete: "SET NULL" });
VendorPackage.belongsTo(CompanyInformation, { onDelete: "CASCADE" });
Vendor.hasMany(VendorPackage);

export default VendorPackage;
