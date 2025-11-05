import db from "../config/database.js";
import User from "./Users.js";
import TaskReplay from "./TaskReplay.js";

const TaskUserLike = db.define('task_user_like', {},{
    freezeTableName: true
});

TaskUserLike.belongsTo(TaskReplay, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
TaskReplay.hasMany(TaskUserLike);
TaskUserLike.belongsTo(User, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
User.hasMany(TaskUserLike);
export default TaskUserLike; 