import db from "../config/database.js";
import { DataTypes } from "sequelize";
import TaskManagement from "./TaskManagement.js";
import User from "./Users.js";

const TaskRead = db.define(
  "task_read",
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    taskManagementId: {
      type: DataTypes.UUID,
      references: {
        model: "task_management",
        key: "id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    userId: {
      type: DataTypes.INTEGER,
      references: {
        model: "users",
        key: "id",
      },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    readAt: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    freezeTableName: true,
  },
);

TaskRead.belongsTo(TaskManagement, {
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
TaskManagement.hasMany(TaskRead, { onDelete: "CASCADE", onUpdate: "CASCADE" });
TaskRead.belongsTo(User, { onDelete: "CASCADE", onUpdate: "CASCADE" });
User.hasMany(TaskRead, { onDelete: "CASCADE", onUpdate: "CASCADE" });

export default TaskRead;
