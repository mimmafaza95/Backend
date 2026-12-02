import db from "../config/database.js";
import { DataTypes } from "sequelize";

const UserDashboardWidget = db.define(
  "user_dashboard_widget",
  {
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    layout: {
      type: DataTypes.TEXT("long"),
      allowNull: false,
      defaultValue: "[]",
    },
  },
  {
    freezeTableName: true,
    tableName: "user_dashboard_widgets",
  },
);

export default UserDashboardWidget;
