import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const WhatsappModule = db.define('whatsapp_module', {
  name: {
    type: DataTypes.STRING,
    validate: {
      notEmpty: {
        msg: 'Nama device wajib di isi'
      }
    }
  },
  number: {
    type: DataTypes.STRING,
    unique: {
      args: true,
      msg: 'Nomor sudah terdaftar!'
    },
    validate: {
      notEmpty: {
        msg: 'Nomor device wajib di isi'
      }
    }
  },
  autoread: {
    type: DataTypes.BOOLEAN
  },
  token: {
    type: DataTypes.TEXT,
    validate: {
      notEmpty: {
        msg: 'Token device wajib di isi'
      }
    }
  },
  phoneNumberId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  wabaId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  deviceType: {
    type: DataTypes.ENUM('waba_official', 'fonnte', 'official', 'apico', 'general', 'baileys'),
    validate: {
      notEmpty: {
        msg: 'Tipe device wajib di isi'
      }
    }
  },
  apiUrl: {
    type: DataTypes.STRING,
    allowNull: true
  },
  apiMethod: {
    type: DataTypes.STRING,
    allowNull: true
  },
  apiHeaders: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  apiPayloadTemplate: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  isWaba: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  status: {
    type: DataTypes.INTEGER
  }
}, {
  freezeTableName: true
})

WhatsappModule.belongsTo(Users, { onDelete: 'CASCADE' });
Users.hasMany(WhatsappModule);
export default WhatsappModule;