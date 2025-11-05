import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const Notification = db.define('notification', {
    title: {
        type: DataTypes.STRING
    },
    description: {
        type: DataTypes.TEXT('long')
    },
    slug: {
        type: DataTypes.STRING
    },
    payload: {
        type: DataTypes.TEXT('long')
    },
    route : {
        type : DataTypes.STRING
    },
    readAt : {
        type : DataTypes.DATE
    },
},{
    freezeTableName: true
})

Notification.belongsTo(Users,{onDelete: 'CASCADE'});
Users.hasMany(Notification)
export default Notification;