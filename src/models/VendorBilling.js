import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import VendorSmtp from "./VendorSmtp.js";
import WhatsappModule from "./WhatsappModule.js";
import Users from "./Users.js";

const VendorBilling = db.define(
  "vendor_billing",
  {
    name: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    billingDate: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Tanggal Penagihan wajib di isi",
        },
      },
    },
    billingTime: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Waktu wajib di isi",
        },
      },
    },
    type: {
      type: DataTypes.STRING,
      allowNull: true,
      validate: {
        notEmpty: {
          msg: "Type penjadwalan wajib di tentukan",
        },
      },
    },
    messageWhatsapp: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    messageWhatsappIsolir: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    messageWhatsappDueDate: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    messageEmail: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
      validate: {
        notEmpty: {
          msg: "Isi pesan belum di tentukan",
        },
      },
    },
    isEmail: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    isWhatsapp: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    pushNotification: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    autoSuspend: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    numberOfDaySuspend: {
      type: DataTypes.INTEGER,
      defaultValue: 3,
    },
    isActive: {
      type: DataTypes.BOOLEAN,
    },
    vendorSmtpId: {
      type: DataTypes.INTEGER,
      validate: {
        notEmpty: {
          msg: "SMTP wajib di isi",
        },
      },
    },
    isUniqueCode: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    uniqueCodeMode: {
      type: DataTypes.ENUM("random", "fixed"),
      defaultValue: "random",
    },
    fixedUniqueCode: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    isWhatsappSuccess: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    messageWhatsappSuccess: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    invoiceFooter: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    invoiceNote: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    invoiceTitle: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    successMessage: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    invoiceConfig: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    tplBilling: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    tplDueDate: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    tplIsolir: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    tplSuccess: {
      type: DataTypes.STRING,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

VendorBilling.belongsTo(Vendor, { onDelete: "cascade" });
Vendor.hasMany(VendorBilling);
VendorBilling.belongsTo(VendorSmtp, { onDelete: "SET NULL" });
VendorSmtp.hasMany(VendorBilling);
VendorBilling.belongsTo(Users, { onDelete: "CASCADE" });
Users.hasOne(VendorBilling);

VendorBilling.belongsTo(WhatsappModule, { onDelete: "SET NULL" });
WhatsappModule.hasOne(VendorBilling);
export default VendorBilling;
