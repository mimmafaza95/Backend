import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const WithdrawalRequest = db.define(
  "withdrawal_request",
  {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    vendorId: { type: DataTypes.INTEGER, allowNull: true },
    amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    adminFee: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    bankName: { type: DataTypes.STRING },
    accountNumber: { type: DataTypes.STRING },
    accountName: { type: DataTypes.STRING },
    status: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "PENDING",
    },
    note: { type: DataTypes.TEXT },
    reviewedBy: { type: DataTypes.INTEGER, allowNull: true },
    reviewedAt: { type: DataTypes.DATE, allowNull: true },
  },
  { freezeTableName: true },
);

WithdrawalRequest.belongsTo(Users, { foreignKey: "userId", onDelete: "CASCADE" });
export default WithdrawalRequest;
