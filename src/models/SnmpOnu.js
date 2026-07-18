import db from "../config/database.js";
import { DataTypes } from "sequelize";
import SnmpDevice from "./SnmpDevice.js";
import Member from "./Member.js";

const SnmpOnu = db.define(
  "snmp_onus",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    deviceId: {
      type: DataTypes.UUID,
      references: {
        model: "snmp_devices",
        key: "id",
      },
      onDelete: "CASCADE",
    },
    memberId: {
      type: DataTypes.INTEGER,
      references: {
        model: "member",
        key: "id",
      },
      allowNull: true,
    },
    memberName: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    onuIndex: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    onuSn: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    onuDescription: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    onuRegistrationStatus: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    onuRxPower: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    onuDistance: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    lastSeenAt: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },

    rawData: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

SnmpOnu.belongsTo(SnmpDevice, {
  foreignKey: "deviceId",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
SnmpDevice.hasMany(SnmpOnu, { foreignKey: "deviceId" });

SnmpOnu.belongsTo(Member, {
  foreignKey: "memberId",
  onDelete: "SET NULL",
  onUpdate: "CASCADE",
});
Member.hasMany(SnmpOnu, { foreignKey: "memberId" });

export default SnmpOnu;
