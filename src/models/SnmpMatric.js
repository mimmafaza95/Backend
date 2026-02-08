import db from "../config/database.js";
import { DataTypes } from "sequelize";
import SnmpDevice from "./SnmpDevice.js";
import SnmpInterface from "./SnmpInterface.js";

const SnmpMatric = db.define(
  "snmp_metrics",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    vendor: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },

    deviceType: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },

    metric: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },

    value: {
      type: DataTypes.DECIMAL(18, 4),
      allowNull: false,
    },

    unit: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

SnmpMatric.belongsTo(SnmpDevice, { onDelete: "CASCADE", onUpdate: "CASCADE" });
SnmpDevice.hasMany(SnmpMatric);

SnmpMatric.belongsTo(SnmpInterface, {
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
SnmpInterface.hasMany(SnmpMatric);

export default SnmpMatric;
