import db from "../config/database.js";
import { DataTypes } from "sequelize";

const Announcement = db.define(
  "announcements",
  {
    title: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    content: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    image: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    type: {
      type: DataTypes.ENUM("text", "image"),
      defaultValue: "text",
    },
    targetRole: {
      type: DataTypes.STRING,
      defaultValue: "vendor",
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
  },
  {
    freezeTableName: true,
    timestamps: true,
  },
);

export default Announcement;
