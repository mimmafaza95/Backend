import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Member from "./Member.js";
import Vendor from "./Vendor.js";
import Users from "./Users.js";
import AccountList from "./AccountList.js";
import DiscountMasters from "./DiscountMasters.js";

const HistoryPayment = db.define(
  "history_payment",
  {
    invoiceId: {
      type: DataTypes.STRING,
    },
    title: {
      type: DataTypes.STRING,
    },
    name: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Pelanggan wajib di isi",
        },
      },
    },
    payToken: {
      type: DataTypes.STRING,
    },
    paymentId: {
      type: DataTypes.STRING,
    },
    paymentType: {
      type: DataTypes.STRING,
    },
    paymentMethod: {
      type: DataTypes.STRING,
    },
    amount: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
      validate: {
        notEmpty: {
          msg: "Jumlah wajib di isi",
        },
      },
    },
    totalAmount: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    status: {
      type: DataTypes.STRING,
    },
    isSettled: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    description: {
      type: DataTypes.STRING,
    },
    paymentUrl: {
      type: DataTypes.STRING,
    },
    monthYear: {
      type: DataTypes.STRING,
    },
    payload: {
      type: DataTypes.TEXT("long"),
    },
    approveBy: {
      type: DataTypes.STRING,
    },
    referencePayment: {
      type: DataTypes.STRING,
    },
    adminFee: {
      type: DataTypes.FLOAT,
    },
    uniqueCode: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    gatewayFee: {
      type: DataTypes.FLOAT,
      allowNull: true,
      defaultValue: null,
    },
    referenceId: {
      type: DataTypes.INTEGER,
    },
    approveDate: {
      type: DataTypes.DATE,
      defaultValue: null,
    },
    skipDiscount: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    discountMasterId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "discount_masters",
        key: "id",
      },
    },
    isPaymentWa : {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    platformFee: {
      type: DataTypes.INTEGER,
      defaultValue: 1500,
    },
    remainingAmount: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
  },
  {
    freezeTableName: true,
  },
);

HistoryPayment.belongsTo(Member, { onDelete: "SET NULL" });
Member.hasMany(HistoryPayment);

HistoryPayment.belongsTo(Vendor, { onDelete: "SET NULL" });
Vendor.hasMany(HistoryPayment);

HistoryPayment.belongsTo(Users, { onDelete: "SET NULL" });
Users.hasMany(HistoryPayment);

HistoryPayment.belongsTo(AccountList, {
  foreignKey: "referenceId",
  as: "voucher",
});

HistoryPayment.belongsTo(HistoryPayment, {
  foreignKey: "referenceId",
  as: "reference",
});
HistoryPayment.hasMany(HistoryPayment, {
  foreignKey: "referenceId",
  as: "references",
});

HistoryPayment.belongsTo(Users, {
  foreignKey: "approveByUserId",
  as: "approveByUser",
});
Users.hasMany(HistoryPayment, {
  foreignKey: "approveByUserId",
  as: "approveByUser",
});

// Relasi ke DiscountMasters (diskon yang dipakai di invoice ini)
HistoryPayment.belongsTo(DiscountMasters, {
  foreignKey: "discountMasterId",
  as: "discount_master",
});
DiscountMasters.hasMany(HistoryPayment, {
  foreignKey: "discountMasterId",
});

export default HistoryPayment;
