import { DataTypes, Sequelize } from 'sequelize';
import db from '../config/database.js';
import Member from './Member.js';
import MemberAlertConfig from './MemberAlertConfig.js';


const MemberAlertLogMonthLy = db.define('member_alert_log_monthly', {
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

MemberAlertLogMonthLy.belongsTo(Member,{ onDelete: 'CASCADE' });
Member.hasMany(MemberAlertLogMonthLy, { onDelete: 'CASCADE' });

MemberAlertLogMonthLy.belongsTo(MemberAlertConfig, { onDelete: 'CASCADE' });
MemberAlertConfig.hasMany(MemberAlertLogMonthLy, { onDelete: 'CASCADE' });

export default MemberAlertLogMonthLy