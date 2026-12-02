import db from "../config/database.js";
import { DataTypes } from "sequelize";

const LandingContent = db.define(
  "landing_contents",
  {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    section: { type: DataTypes.STRING(50), allowNull: false },
    content: { type: DataTypes.TEXT("long"), allowNull: false },
  },
  { freezeTableName: true },
);

export default LandingContent;
