import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import Users from "./Users.js";
import WhatsappModule from "./WhatsappModule.js";
import CompanyInformation from "./CompanyInformation.js";

const BroadcastBot = db.define('broadcast_bot', {
  title: {
    type: DataTypes.STRING,
    allowNull: true,
    validate : {
      notEmpty : {
        msg : "Judul wajib di isi"
      }
    }
  },
  memberListId: {
    type: DataTypes.TEXT('long'),
    allowNull: true,
    validate : {
      notEmpty : {
        msg : "Daftar tujuan wajib di isi"
      }
    }
  },
  targetAll: {
    type: DataTypes.BOOLEAN
  },
  message: {
    type: DataTypes.TEXT('long'),
    validate : {
      notEmpty : {
        msg : "Isi pesan wajib di isi"
      }
    }
  },
  filterBy: {
    type: DataTypes.STRING,
    defaultValue: 'wilayah'
  },
  monthYear: {
    type: DataTypes.STRING,
    allowNull: true
  },
}, {
  freezeTableName: true,
})

BroadcastBot.belongsTo(CompanyInformation, { onDelete: 'CASCADE'});
BroadcastBot.belongsTo(Vendor, { onDelete: 'CASACADE' })
Vendor.hasMany(BroadcastBot);
BroadcastBot.belongsTo(WhatsappModule, { onDelete: "CASCADE" });
WhatsappModule.hasMany(BroadcastBot);
BroadcastBot.belongsTo(Users, { onDelete: "CASCADE" });
Users.hasMany(BroadcastBot);

export default BroadcastBot;