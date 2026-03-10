import db from "../config/database.js";
import { DataTypes } from "sequelize";
import ChartOfAccount from "./ChartOfAccount.js";
import Vendor from "./Vendor.js";
import Users from "./Users.js";
import HistoryPayment from "./HistoryPayment.js";

const JournalVoucher = db.define(
  "journal_voucher",
  {
    number: {
      type: DataTypes.STRING,
    },
    totalDebit: {
      type: DataTypes.DECIMAL(15, 2),
    },
    totalCredit: {
      type: DataTypes.DECIMAL(15, 2),
    },
    referenceTable: {
      type: DataTypes.STRING,
    },
    usedFor: {
      type: DataTypes.STRING,
    },
    referenceId: {
      type: DataTypes.INTEGER,
    },
    transactionType: {
      type: DataTypes.ENUM(["CSB", "VO", "VG", "VR", "JV", "VS", "CR", "STL"]),
    },
    transactionTypeName: {
      type: DataTypes.STRING,
    },
    description: {
      type: DataTypes.TEXT("long"),
    },
    transDate: {
      type: DataTypes.DATEONLY,
      validate: {
        notEmpty: {
          msg: "Tanggal wajib di isi",
        },
      },
    },
    invoiceId: {
      type: DataTypes.STRING,
    },
    journalVersion: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
  },
  {
    freezeTableName: true,
  },
);

JournalVoucher.belongsTo(Vendor, { onDelete: "SET NULL" });
Vendor.hasMany(JournalVoucher);
JournalVoucher.belongsTo(Users, { onDelete: "SET NULL" });
Users.hasMany(JournalVoucher);
JournalVoucher.belongsTo(HistoryPayment, { foreignKey: "referenceId" });
HistoryPayment.hasOne(JournalVoucher, { foreignKey: "referenceId" });
export default JournalVoucher;
