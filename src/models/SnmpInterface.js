import db from "../config/database.js";
import { DataTypes } from "sequelize";
import SnmpDevice from "./SnmpDevice.js";

const SnmpInterface = db.define(
  "snmp_interfaces",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    ifIndex: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },

    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },

    description: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    type: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },

    speed: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },

    isUplink: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },

    isMonitoring: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },

    lastStatus: {
      type: DataTypes.ENUM("up", "down"),
      allowNull: true,
    },

    adminStatus: {
      type: DataTypes.ENUM("up", "down"),
      allowNull: true,
    },

    operStatus: {
      type: DataTypes.ENUM("up", "down"),
      allowNull: true,
    },

    lastSeenAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },

    lastChangeAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

SnmpInterface.belongsTo(SnmpDevice, {
  foreignKey: "deviceId",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});

export default SnmpInterface;
