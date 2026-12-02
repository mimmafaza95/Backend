import db from "../config/database.js";
import { DataTypes } from "sequelize";
import User from "./Users.js";
import TaskReplay from "./TaskReplay.js";

const TaskUserLike = db.define('task_user_like', {
    emoji: {
        type: DataTypes.STRING(16),
        allowNull: true,
        defaultValue: "👍"
    }
},{
    freezeTableName: true
});

TaskUserLike.belongsTo(TaskReplay, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
TaskReplay.hasMany(TaskUserLike);
TaskUserLike.belongsTo(User, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
User.hasMany(TaskUserLike);
export default TaskUserLike; 