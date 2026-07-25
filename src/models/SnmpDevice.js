import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";
import VendorRegion from "./VendorRegion.js";
import VendorMikrotik from "./VendorMikrotik.js";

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
    type: DataTypes.STRING(255),
    allowNull: false,
  },

  connectionType: {
    type: DataTypes.ENUM("ssh", "telnet", "ssh_mikrotik", "telnet_mikrotik", "ssh_direct", "telnet_direct"),
    defaultValue: "ssh",
  },

  telnetUsername: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },

  telnetPassword: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },

  telnetPort: {
    type: DataTypes.INTEGER,
    defaultValue: 22,
  },

  telnetEnablePassword: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },

  location: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },

  onuCommand: {
    type: DataTypes.TEXT,
    allowNull: true,
  },

  onuHeaders: {
    type: DataTypes.TEXT,
    allowNull: true,
  },

  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },

  isVirtual: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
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
  foreignKey: "companyInformationId",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
CompanyInformation.hasMany(SnmpDevice);

SnmpDevice.belongsTo(VendorRegion, {
  foreignKey: "vendorRegionId",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
VendorRegion.hasMany(SnmpDevice);

SnmpDevice.belongsTo(VendorMikrotik, {
  foreignKey: "vendorMikrotikId",
  onDelete: "SET NULL",
  onUpdate: "CASCADE",
});
VendorMikrotik.hasMany(SnmpDevice, { foreignKey: "vendorMikrotikId" });

export default SnmpDevice;
