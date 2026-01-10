import { DataTypes, Sequelize } from 'sequelize';
import db from '../config/database.js';
import Member from './Member.js';
import MemberAlertConfig from './MemberAlertConfig.js';


const MemberAlertLogDaily = db.define('member_alert_log_daily', {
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

MemberAlertLogDaily.belongsTo(Member,{ onDelete: 'CASCADE' });
Member.hasMany(MemberAlertLogDaily, { onDelete: 'CASCADE' });

MemberAlertLogDaily.belongsTo(MemberAlertConfig, { onDelete: 'CASCADE' });
MemberAlertConfig.hasMany(MemberAlertLogDaily, { onDelete: 'CASCADE' });

export default MemberAlertLogDaily