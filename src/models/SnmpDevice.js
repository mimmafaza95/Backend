import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";
import VendorRegion from "./VendorRegion.js";

const SnmpDevice = db.define("snmp_device", {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING(100),
    allowNull: false,
  },

  deviceType: {
    type: DataTypes.ENUM(
      "core_router",
      "distribution_router",
      "olt",
      "switch",
      "customer_router",
    ),
    allowNull: false,
  },

  vendor: {
    type: DataTypes.ENUM(
      "mikrotik",
      "zte",
      "huawei",
      "fiberhome",
      "hsgq",
      "other",
    ),
    allowNull: true,
  },

  ipAddress: {
    type: DataTypes.STRING(45),
    allowNull: false,
  },

  snmpVersion: {
    type: DataTypes.ENUM("v1", "v2c", "v3"),
    defaultValue: "v2c",
  },

  snmpPort: {
    type: DataTypes.INTEGER,
    defaultValue: 161,
  },

  community: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },

  v3Username: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },

  v3AuthProtocol: {
    type: DataTypes.ENUM("MD5", "SHA"),
    allowNull: true,
  },

  v3AuthPassword: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },

  v3PrivProtocol: {
    type: DataTypes.ENUM("DES", "AES"),
    allowNull: true,
  },

  v3PrivPassword: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },

  pollingInterval: {
    type: DataTypes.INTEGER,
    defaultValue: 60,
  },

  timeout: {
    type: DataTypes.INTEGER,
    defaultValue: 3000,
  },

  retry: {
    type: DataTypes.INTEGER,
    defaultValue: 1,
  },

  location: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },

  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },

  lastSeenAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  cpuUsage: {
    type: DataTypes.INTEGER,
    allowNull: true,
    defaultValue: 0,
  },
  memoryUsage: {
    type: DataTypes.INTEGER,
    allowNull: true,
    defaultValue: 0,
  },
  chassisTemp: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  fanStatus: {
    type: DataTypes.STRING(50),
    allowNull: true,
  },
  uptime: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
});

SnmpDevice.belongsTo(CompanyInformation, {
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
CompanyInformation.hasMany(SnmpDevice);

SnmpDevice.belongsTo(VendorRegion, {
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
VendorRegion.hasMany(SnmpDevice);

export default SnmpDevice;
