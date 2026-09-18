import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const AiUsageLog = db.define(
  "ai_usage_log",
  {
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    vendorMikrotikId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    sessionId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    messageId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    model: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    promptTokens: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    completionTokens: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    reasoningTokens: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    cachedTokens: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    totalTokens: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    costIdr: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    isFree: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    balanceBefore: {
      type: DataTypes.FLOAT,
      allowNull: true,
    },
    balanceAfter: {
      type: DataTypes.FLOAT,
      allowNull: true,
    },
    meta: {
      type: DataTypes.JSON,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

AiUsageLog.belongsTo(Users, { foreignKey: "userId", onDelete: "CASCADE" });
Users.hasMany(AiUsageLog, { foreignKey: "userId" });

export default AiUsageLog;
