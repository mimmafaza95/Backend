import { DataTypes } from "sequelize";
import db from "../config/database.js";
import Member from "./Member.js";

const MemberSessionHistory = db.define(
  "member_session_history",
  {
    id: {
      type: DataTypes.BIGINT,
      primaryKey: true,
      autoIncrement: true,
    },

    memberId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },

    memberType: {
      type: DataTypes.ENUM("hotspot", "ppoe", "static"),
      allowNull: false,
    },

    username: {
      type: DataTypes.STRING,
      allowNull: false,
    },

    event: {
      type: DataTypes.ENUM("up", "down"),
      allowNull: false,
    },

    ipAddress: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    macAddress: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    interface: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    routerIdentity: {
      type: DataTypes.STRING,
      allowNull: true,
    },

    durationSec: {
      type: DataTypes.BIGINT,
      allowNull: true,
      comment: "Durasi sesi (detik), diisi saat event down",
    },
  },
  {
    freezeTableName: true,
  },
);

MemberSessionHistory.belongsTo(Member, { onDelete: "cascade" });
Member.hasMany(MemberSessionHistory);

export default MemberSessionHistory;
