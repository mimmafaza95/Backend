import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const RekeningVendor = db.define(
  "rekening_vendor",
  {
    name: {
      type: DataTypes.STRING,
      allowNull: true,
      validate: {
        notEmpty: {
          msg: "Nama wajib di isi",
        },
      },
    },
    bank: {
      type: DataTypes.STRING,
      allowNull: true,
      validate: {
        notEmpty: {
          msg: "Bank wajib di isi",
        },
      },
    },
    accountNumber: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Nomor rekening wajib di isi",
        },
      },
    },
    bankType: {
      type: DataTypes.STRING,
    },
    vendorPaymentType: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Type pembayaran wajib di isi",
        },
      },
    },
    key1: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    key2: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    tripayMerchantCode: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    encryptCallback: {
      type: DataTypes.TEXT,
    },
    customerAdminFee: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    feePolicy: {
      type: DataTypes.STRING,
      defaultValue: "full",
    },
    balance: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    referralBalance: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    paymentMethodSelected: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    transactionPin: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    isWaPaymentActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    manualPaymentConfig: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    defaultPaymentActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
  },
  {
    freezeTableName: true,
  },
);

RekeningVendor.belongsTo(Users, { onDelete: "CASCADE" });
Users.hasOne(RekeningVendor);
export default RekeningVendor;
