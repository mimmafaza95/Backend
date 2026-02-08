import db from "../config/database.js";
import { DataTypes } from "sequelize";

const SnmpOid = db.define(
  "snmp_oids",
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

    oid: {
      type: DataTypes.STRING(150),
      allowNull: false,
    },

    isTable: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },

    description: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

export default SnmpOid;
