import { DataTypes } from 'sequelize';
import db from '../config/database.js';
import TaskManagement from './TaskManagement.js';
import Users from './Users.js';

const TaskAsignUser = db.define('task_asign_user', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    taskManagementId: {
        type: DataTypes.UUID, 
        references: { 
            model: 'task_management',
            key: 'id'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
    },
    userId: {
        type: DataTypes.INTEGER,
        references: {
            model: 'users',
            key: 'id'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
    }
},{
    freezeTableName: true
});

TaskAsignUser.belongsTo(TaskManagement, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
TaskManagement.hasMany(TaskAsignUser, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
TaskAsignUser.belongsTo(Users, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
Users.hasMany(TaskAsignUser, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
export default TaskAsignUser;