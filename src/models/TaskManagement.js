import db from "../config/database.js";
import { DataTypes } from "sequelize";
import TaskGroup from "./TaskGroup.js";
import StatusTask from "./StatusTask.js";
import Member from "./Member.js";
const TaskManagement = db.define(
  "task_management",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
      primaryKey: true,
    },
    title: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Judul wajib diisi",
        },
      },
    },
    description: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    asignUserId: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    priority: {
      type: DataTypes.ENUM("Rendah", "Sedang", "Tinggi"),
      defaultValue: "Sedang",
      allowNull: false,
    },
    dueDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    startDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    endDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    progress: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      validate: {
        min: 0,
        max: 100,
      },
    },
    taskType: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    registrationData: {
      type: DataTypes.JSON,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

TaskManagement.belongsTo(TaskGroup, {
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
TaskGroup.hasMany(TaskManagement);
TaskManagement.belongsTo(StatusTask, {
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
StatusTask.hasMany(TaskManagement);
TaskManagement.belongsTo(Member, { onDelete: "SET NULL" });
Member.hasMany(TaskManagement, { onDelete: "SET NULL" });

// Subtask associations
TaskManagement.hasMany(TaskManagement, {
  as: "subtasks",
  foreignKey: "taskManagementId",
  onDelete: "CASCADE",
});
TaskManagement.belongsTo(TaskManagement, {
  as: "parent",
  foreignKey: "taskManagementId",
});

export default TaskManagement;
