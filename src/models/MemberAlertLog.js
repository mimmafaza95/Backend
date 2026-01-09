import { DataTypes, Sequelize } from 'sequelize';
import db from '../config/database.js';
import Member from './Member.js';
import MemberAlertConfig from './MemberAlertConfig.js';


const MemberAlertLog = db.define('member_alert_log', {
    memberType: {
        type: DataTypes.ENUM('hotspot', 'ppoe', 'static'),
        allowNull: false
    },

    metric: {
        type: DataTypes.STRING,
        allowNull: false
    },

    metricValue: {
        type: DataTypes.BIGINT,
        allowNull: false
    },

    status: {
        type: DataTypes.ENUM('triggered', 'sent', 'resolved'),
        allowNull: false,
        defaultValue: 'triggered'
    },

    triggeredAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn('NOW')
    },

    sentAt: {
        type: DataTypes.DATE,
        allowNull: true
    },

    resolvedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
}, {
    freezeTableName: true
});

MemberAlertLog.belongsTo(Member,{ onDelete: 'CASCADE' });
Member.hasMany(MemberAlertLog, { onDelete: 'CASCADE' });

MemberAlertLog.belongsTo(MemberAlertConfig, { onDelete: 'CASCADE' });
MemberAlertConfig.hasMany(MemberAlertLog, { onDelete: 'CASCADE' });

export default MemberAlertLog