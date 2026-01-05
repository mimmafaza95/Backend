import { DataTypes } from 'sequelize'
import db from "../config/database.js"
import Member from './Member.js';

const MemberSession = db.define('member_sessions', {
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
        type: DataTypes.ENUM('hotspot', 'ppoe', 'static'),
        allowNull: false,
    },

    sessionId: {
        type: DataTypes.STRING,
        allowNull: true,
    },

    sessionKey: {
        type: DataTypes.STRING,
        allowNull: true,
    },

    username: {
        type: DataTypes.STRING,
        allowNull: false,
    },

    ipAddress: {
        type: DataTypes.STRING,
        allowNull: false,
    },

    macAddress: {
        type: DataTypes.STRING,
        allowNull: true,
    },

    uptime: {
        type: DataTypes.STRING,
        allowNull: true,
    },

    rxBytes: {
        type: DataTypes.BIGINT,
        allowNull: true,
        defaultValue: 0,
    },

    txBytes: {
        type: DataTypes.BIGINT,
        allowNull: true,
        defaultValue: 0,
    },

}, {
    freezeTableName: true
})

MemberSession.belongsTo(Member, { onDelete: 'cascade' });
Member.hasMany(MemberSession);

export default MemberSession;
