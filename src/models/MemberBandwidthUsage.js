import db from "../config/database.js";
import { DataTypes, Sequelize } from "sequelize";
import Member from "./Member.js";

const MemberBandwidthUsage = db.define('member_bandwidth_usage', {
    id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        allowNull: false,
        primaryKey: true,
    },
    memberType: {
        type: DataTypes.ENUM('hotspot', 'ppoe', 'static'),
        allowNull: false
    },

    uptimeSec: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'lama online dalam detik',
        defaultValue: 0
    },

    rxBytes: {
        type: DataTypes.BIGINT,
        allowNull: false,
        defaultValue: 0
    },

    txBytes: {
        type: DataTypes.BIGINT,
        allowNull: false,
        defaultValue: 0
    },

    totalBytes: {
        type: DataTypes.BIGINT,
        allowNull: false,
        defaultValue: 0
    },

    rateRx: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'bps'
    },

    rateTx: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'bps'
    },
}, {
    freezeTableName: true
})

MemberBandwidthUsage.belongsTo(Member, { onDelete: 'CASCADE' });
Member.hasMany(MemberBandwidthUsage, { onDelete: 'CASCADE' });

export default MemberBandwidthUsage;