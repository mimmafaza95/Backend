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
    speed: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    features: {
      type: DataTypes.TEXT,
      allowNull: true,
      get() {
        const raw = this.getDataValue("features");
        if (!raw) return [];
        try {
          return JSON.parse(raw);
        } catch {
          return [];
        }
      },
      set(value) {
        if (typeof value === "string") {
          this.setDataValue("features", value);
        } else {
          this.setDataValue("features", JSON.stringify(value || []));
        }
      },
    },
    isPopular: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    showOnLanding: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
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
