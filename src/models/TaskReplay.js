import db from "../config/database.js";
import { DataTypes } from "sequelize";
import TaskManagement from "./TaskManagement.js";
import User from "./Users.js";

const TaskReplay = db.define('task_replay', {
    name: {
        type: DataTypes.STRING
    },
    message: { 
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
    replayType: {
        type: DataTypes.STRING,
        allowNull: true
    },
    isRead: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        allowNull: true
    },
    channel: {
        type: DataTypes.STRING(50),
        defaultValue: "web",
        allowNull: true
    },
}, {
    freezeTableName: true
});

TaskReplay.belongsTo(TaskManagement, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
TaskManagement.hasMany(TaskReplay);
TaskReplay.belongsTo(User, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
User.hasMany(TaskReplay);
export default TaskReplay;
