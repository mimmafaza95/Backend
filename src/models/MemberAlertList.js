import { DataTypes } from 'sequelize';
import db from '../config/database.js';
import MemberAlertConfig from './MemberAlertConfig.js';
import Users from './Users.js';

const MemberAlertList = db.define('member_alert_list', {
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

MemberAlertList.belongsTo(MemberAlertConfig, {
  foreignKey: 'memberAlertConfigId',
});

MemberAlertConfig.hasMany(MemberAlertList, {
  foreignKey: 'memberAlertConfigId',
});

MemberAlertList.belongsTo(Users, {
  foreignKey: 'userId',
});

export default MemberAlertList;
