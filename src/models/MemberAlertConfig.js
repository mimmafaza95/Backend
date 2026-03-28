import { DataTypes } from 'sequelize';
import db from '../config/database.js';
import CompanyInformation from './CompanyInformation.js';
import Member from './Member.js';

const MemberAlertConfig = db.define('member_alert_config', {

  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },

  scope: {
    type: DataTypes.ENUM('global', 'member', 'profile'),
    allowNull: false,
    defaultValue: 'global',
  },

  companyInformationId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },

  memberType: {
    type: DataTypes.ENUM('hotspot', 'ppoe', 'static', 'all'),
    allowNull: false,
    defaultValue: 'all',
  },

  metric: {
    type: DataTypes.ENUM(
      'rx', 'tx', 'total',
      'session', 'uptime', 'downtime', 'status',
      'latency', 'packet_loss', 'jitter',
      'signal', 'snr', 'ccq'
    ),
    allowNull: false,
  },

  operator: {
    type: DataTypes.ENUM('>', '>=', '<', '<=', '='),
    allowNull: false,
  },

  thresholdValue: {
    type: DataTypes.BIGINT,
    allowNull: false,
  },

  thresholdType: {
    type: DataTypes.ENUM('absolute', 'percentage', 'duration'),
    allowNull: false,
    defaultValue: 'absolute',
  },

  durationSec: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },

  cooldownSec: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 3600,
  },

  isActive: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },

  sendWhatsapp: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },

  sendEmail: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },

  sendWebPush: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },

  severity: {
    type: DataTypes.ENUM('low', 'info', 'warning', 'critical'),
    allowNull: false,
    defaultValue: 'info',
  },
}, {
  freezeTableName: true,
  timestamps: true,
});


// ================= RELATION =================
MemberAlertConfig.belongsTo(CompanyInformation, {
  foreignKey: 'companyInformationId',
});

export default MemberAlertConfig;
 