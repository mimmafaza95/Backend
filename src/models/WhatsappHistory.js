import db from "../config/database.js";
import { DataTypes } from "sequelize";
import WhatsappModule from "./WhatsappModule.js";

const WhatsappHistory = db.define('whatsapp_history', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    allowNull: false,
    primaryKey: true,
  },
  whatsapp_module_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  from: {
    type: DataTypes.STRING,
    allowNull: false
  },
  to: {
    type: DataTypes.STRING,
    allowNull: false
  },
  message: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  messageId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  type: {
    type: DataTypes.ENUM('text', 'image', 'document', 'video', 'template'),
    defaultValue: 'text'
  },
  status: {
    type: DataTypes.ENUM('sent', 'delivered', 'read', 'failed'),
    defaultValue: 'sent'
  },
  isIncoming: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  isRead: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: true
  },
  taskManagementId: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  memberId: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  rawResponse: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  freezeTableName: true
});

WhatsappHistory.belongsTo(WhatsappModule, { foreignKey: 'whatsapp_module_id', onDelete: 'CASCADE' });
WhatsappModule.hasMany(WhatsappHistory, { foreignKey: 'whatsapp_module_id' });

export default WhatsappHistory;
