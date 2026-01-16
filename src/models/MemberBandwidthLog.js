import { DataTypes } from "sequelize";
import db from "../config/database.js";
import Member from "./Member.js";
import VendorMikrotik from "./VendorMikrotik.js";

const MemberBandwidthLog = db.define(
  "member_bandwidth_log",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
      primaryKey: true,
    },

    memberType: {
      type: DataTypes.ENUM("hotspot", "ppoe", "static"),
      allowNull: false,
    },

    routerIdentity: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    source: {
      type: DataTypes.ENUM("queue", "hotspot", "ppp"),
      allowNull: false,
    },

    username: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "hotspot/ppp username",
    },

    ipAddress: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    macAddress: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    sessionCount: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "khusus hotspot, jumlah device",
      defaultValue: 0,
    },

    uptimeSec: {
      type: DataTypes.BIGINT,
      allowNull: true,
      comment: "lama online dalam detik",
      defaultValue: 0,
    },

    rxBytes: {
      type: DataTypes.BIGINT,
      allowNull: false,
      defaultValue: 0,
    },

    txBytes: {
      type: DataTypes.BIGINT,
      allowNull: false,
      defaultValue: 0,
    },

    totalBytes: {
      type: DataTypes.BIGINT,
      allowNull: false,
      defaultValue: 0,
    },

    lastRxBytes: {
      type: DataTypes.BIGINT,
      allowNull: true,
      defaultValue: 0,
    },

    lastTxBytes: {
      type: DataTypes.BIGINT,
      allowNull: true,
      defaultValue: 0,
    },

    lastTotalBytes: {
      type: DataTypes.BIGINT,
      allowNull: true,
      defaultValue: 0,
    },

    usageRx: {
      type: DataTypes.BIGINT,
      allowNull: true,
      defaultValue: 0,
    },

    usageTx: {
      type: DataTypes.BIGINT,
      allowNull: true,
      defaultValue: 0,
    },

    rateRx: {
      type: DataTypes.BIGINT,
      allowNull: true,
      comment: "bps",
    },

    rateTx: {
      type: DataTypes.BIGINT,
      allowNull: true,
      comment: "bps",
    },

    isOnline: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
    },

    rawData: {
      type: DataTypes.JSON,
      allowNull: true,
      comment: "raw payload dari mikrotik (debug & audit)",
    },
  },
  {
    freezeTableName: true,
  }
);

MemberBandwidthLog.belongsTo(Member, { onDelete: "CASCADE" });
Member.hasMany(MemberBandwidthLog, { onDelete: "CASCADE" });

MemberBandwidthLog.belongsTo(VendorMikrotik, { onDelete: "CASCADE" });
VendorMikrotik.hasMany(MemberBandwidthLog);

export default MemberBandwidthLog;
