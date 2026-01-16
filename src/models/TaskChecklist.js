import db from "../config/database.js";
import { DataTypes } from "sequelize";
import TaskManagement from "./TaskManagement.js";
import User from "./Users.js";

const TaskChecklist = db.define(
  "task_checklist",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        notEmpty: {
          msg: "Judul checklist wajib diisi",
        },
      },
    },
    isCompleted: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    sortOrder: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
  },
  {
    freezeTableName: true,
  }
);

TaskChecklist.belongsTo(TaskManagement, {
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
TaskManagement.hasMany(TaskChecklist);
TaskChecklist.belongsTo(User, {
  as: "assignedUser",
  foreignKey: "assignedUserId",
  onDelete: "SET NULL",
});

export default TaskChecklist;
