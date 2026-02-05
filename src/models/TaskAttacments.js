import db from "../config/database.js";
import { DataTypes } from "sequelize";
import TaskManagement from "./TaskManagement.js";
import TaskReplay from "./TaskReplay.js";
import User from "./Users.js";

const TaskAttachments = db.define(
  "task_attachments",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
      allowNull: false,
    },
    fileName: {
      type: DataTypes.STRING,
    },
    filePath: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    fileType: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    fileSize: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    fileUrl: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    previewUrl: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    taskManagementId: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "task_management",
        key: "id",
      },
    },
    taskReplayId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "task_replay",
        key: "id",
      },
    },
    uploadedBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "users",
        key: "id",
      },
    },
  },
  {
    freezeTableName: true,
  },
);

TaskAttachments.belongsTo(TaskManagement, {
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
TaskManagement.hasMany(TaskAttachments);
TaskAttachments.belongsTo(TaskReplay, {
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
});
TaskReplay.hasMany(TaskAttachments);
TaskAttachments.belongsTo(User, {
  as: "uploader",
  foreignKey: "uploadedBy",
  onDelete: "SET NULL",
});

export default TaskAttachments;
