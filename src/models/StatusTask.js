import db from "../config/database.js";
import { DataTypes } from "sequelize";
import User from "./Users.js";

const StatusTask = db.define('status_task', {
    name: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: "Nama status tidak boleh kosong"
            }
        }
    },
    color: {
        type: DataTypes.STRING,
        defaultValue: "#5F9EA0"
    },
    sortOrder: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    taskGroupId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    statusGlobalId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    hidden: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    }
}, {
    freezeTableName: true
});

StatusTask.belongsTo(User, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
User.hasMany(StatusTask);
export default StatusTask;