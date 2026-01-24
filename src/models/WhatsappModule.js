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
      msg: 'Email sudah terdaftar!'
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
    type: DataTypes.STRING,
    validate: {
      notEmpty: {
        msg: 'Token device wajib di isi'
      }
    }
  },
  deviceType: {
    type: DataTypes.ENUM('wiku', 'fonnte'),
    validate: {
      notEmpty: {
        msg: 'Tipe device wajib di isi'
      }
    }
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