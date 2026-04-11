import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";
import HistoryPayment from "./HistoryPayment.js";

const BankMutation = db.define(
  "bank_mutations",
  {
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    bankName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    accountNumber: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    mutationDate: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    amount: {
      type: DataTypes.FLOAT,
      allowNull: false,
    },
    type: {
      type: DataTypes.ENUM("CR", "DB"),
      defaultValue: "CR",
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    senderName: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    reference: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
    },
    isMatched: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    historyPaymentId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  }
);

BankMutation.belongsTo(Users, { foreignKey: "userId", onDelete: "CASCADE" });
Users.hasMany(BankMutation, { foreignKey: "userId" });

BankMutation.belongsTo(HistoryPayment, { foreignKey: "historyPaymentId", onDelete: "SET NULL" });
HistoryPayment.hasOne(BankMutation, { foreignKey: "historyPaymentId" });

export default BankMutation;
