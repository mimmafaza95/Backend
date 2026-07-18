import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";
import SnmpDevice from "./SnmpDevice.js";

const OltWidget = db.define("olt_widget", {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  title: {
    type: DataTypes.STRING(150),
    allowNull: false,
  },
  command: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  displayType: {
    type: DataTypes.ENUM("raw", "table", "metric", "group", "log", "code", "info"),
    defaultValue: "raw",
  },
  position: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },

  lastOutput: {
    type: DataTypes.TEXT("long"),
    allowNull: true,
  },
});

OltWidget.belongsTo(SnmpDevice, {
  foreignKey: "snmpDeviceId",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
SnmpDevice.hasMany(OltWidget, { foreignKey: "snmpDeviceId" });

OltWidget.belongsTo(CompanyInformation, {
  foreignKey: "companyInformationId",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
CompanyInformation.hasMany(OltWidget);

export default OltWidget;
