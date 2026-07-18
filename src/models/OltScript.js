import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";
import SnmpDevice from "./SnmpDevice.js";

const OltScript = db.define("olt_script", {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  name: {
    type: DataTypes.STRING(150),
    allowNull: false,
  },
  command: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  vendor: {
    type: DataTypes.ENUM("zte", "hsgq", "huawei", "fiberhome", "other"),
    defaultValue: "zte",
  },
  description: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },

  connectionType: {
    type: DataTypes.ENUM("ssh", "telnet"),
    defaultValue: "ssh",
  },
});

OltScript.belongsTo(CompanyInformation, {
  foreignKey: "companyInformationId",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
CompanyInformation.hasMany(OltScript);

OltScript.belongsTo(SnmpDevice, {
  foreignKey: "snmpDeviceId",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
SnmpDevice.hasMany(OltScript, { foreignKey: "snmpDeviceId" });

export default OltScript;
