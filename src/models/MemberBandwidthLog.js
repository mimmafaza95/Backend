import { DataTypes } from "sequelize";
import db from "../config/database.js";
import Member from "./Member.js";
import VendorMikrotik from "./VendorMikrotik.js";

const MemberBandwidthLog = db.define('member_bandwidth_log', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        allowNull: false,
        primaryKey: true,
    },
    memberType: {
        type: DataTypes.ENUM('hotspot', 'ppoe', 'static'),
        allowNull: false
    },
    rxBytes: {
        type: DataTypes.BIGINT,
        allowNull: false
    },

    txBytes: {
        type: DataTypes.BIGINT,
        allowNull: false
    },

    totalBytes: {
        type: DataTypes.BIGINT,
        allowNull: true
    },

}, {
    freezeTableName: true
});

MemberBandwidthLog.belongsTo(Member, { onDelete: 'CASCADE' });
Member.hasMany(MemberBandwidthLog, { onDelete: 'CASCADE' });

MemberBandwidthLog.belongsTo(VendorMikrotik, { onDelete: 'CASCADE' });
VendorMikrotik.hasMany(MemberBandwidthLog);

export default MemberBandwidthLog;