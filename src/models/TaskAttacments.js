import db from "../config/database.js";
import { DataTypes } from "sequelize";
import TaskManagement from "./TaskManagement.js";
const TaskAttachments = db.define('task_attachments', {
    fileName: {
        type: DataTypes.STRING
    },
    filePath: {
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
    fileType: {
        type: DataTypes.STRING,
        allowNull: true
    },
    fileSize: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    fileUrl: {
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
}, {
    freezeTableName: true
});

TaskAttachments.belongsTo(TaskManagement, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
TaskManagement.hasMany(TaskAttachments);

export default TaskAttachments;
