import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";
import Vendor from "./Vendor.js";


const LogActivity = db.define('log_activity', {
    title: {
        type: DataTypes.STRING
    },
    logType: {
        type: DataTypes.STRING
    },
    method: {
        type: DataTypes.STRING
    },
    payload: {
        type: DataTypes.TEXT('long')
    },
    action: {
        type: DataTypes.STRING
    },
    icon: {
        type: DataTypes.STRING
    },
    severity: {
        type: DataTypes.STRING
    },
    message : {
        type : DataTypes.TEXT('long')
    }
}, {
    freezeTableName: true
})

LogActivity.belongsTo(Users, { onDelete: 'CASCADE' });
LogActivity.belongsTo(Vendor,{ onDelete : "CASCADE"});
export default LogActivity;