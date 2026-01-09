import { DataTypes } from 'sequelize';
import db from '../config/database.js';
import MemberAlertConfig from './MemberAlertConfig.js';
import Users from './Users.js';

const MemberAlertRecipients = db.define('member_alert_recipients', {
  id: {
    type: DataTypes.BIGINT,
    autoIncrement: true,
    primaryKey: true,
  },

  memberAlertConfigId: {
    type: DataTypes.BIGINT,
    allowNull: false, 
  },

  userId: {
    type: DataTypes.INTEGER,
    allowNull: false, 
  }

}, {
  freezeTableName: true,
  timestamps: true
});

MemberAlertRecipients.belongsTo(MemberAlertConfig, {
  foreignKey: 'memberAlertConfigId',
});

MemberAlertConfig.hasMany(MemberAlertRecipients, {
  foreignKey: 'memberAlertConfigId',
});

MemberAlertRecipients.belongsTo(Users, {
  foreignKey: 'userId',
});

export default MemberAlertRecipients;
