import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const UserSubscribtion = db.define('user_subscribtion',{
    fcm : {
        type : DataTypes.TEXT('long'),
        allowNull: true
    },
    fcmAuth : {
        type : DataTypes.STRING,
        allowNull: true
    },
    type : {
        type : DataTypes.STRING,
        allowNull: true
    }
},{
    freezeTableName: true
})

UserSubscribtion.belongsTo(Users,{ onDelete : "CASCADE",onUpdate : "CASCADE"})
export default UserSubscribtion;