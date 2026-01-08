import { DataTypes } from 'sequelize';
import db from '../config/database.js';
import Member from './Member.js';
import MemberAlertConfig from './MemberAlertConfig.js';

const MemberAlertMember = db.define('member_alert_member', {
  id: {
    type: DataTypes.BIGINT,
    autoIncrement: true,
    primaryKey: true,
  },

  memberAlertConfigId: {
    type: DataTypes.BIGINT,
    allowNull: false, 
  },

  memberId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  }

}, {
  freezeTableName: true,
  timestamps: true
});

MemberAlertMember.belongsTo(MemberAlertConfig, {
  foreignKey: 'memberAlertConfigId',
  as: 'alert_config'
});

MemberAlertConfig.hasMany(MemberAlertMember, {
  foreignKey: 'memberAlertConfigId',
  as: 'members'
});

MemberAlertMember.belongsTo(Member, {
  foreignKey: 'memberId',
  as: 'member'
});

export default MemberAlertMember;
