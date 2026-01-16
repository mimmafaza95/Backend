import db from "../config/database.js";
import { DataTypes } from "sequelize";
import TaskReplay from "./TaskReplay.js";
import User from "./Users.js";

const TaskMention = db.define(
  "task_mention",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
  },
  {
    freezeTableName: true,
  }
);

TaskMention.belongsTo(TaskReplay, { onDelete: "CASCADE", onUpdate: "CASCADE" });
TaskReplay.hasMany(TaskMention);
TaskMention.belongsTo(User, {
  as: "mentionedUser",
  foreignKey: "mentionedUserId",
  onDelete: "CASCADE",
});

export default TaskMention;
