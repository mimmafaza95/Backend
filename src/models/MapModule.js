import db from "../config/database.js";
import { DataTypes } from "sequelize";

const MapModule = db.define(
  "map_modules",
  {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(100), allowNull: false },
    type: { type: DataTypes.STRING(100), allowNull: false },
    icon: { type: DataTypes.STRING(50), allowNull: false, defaultValue: "map-pin" },
    color: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "#a855f7" },
    isDefault: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  { freezeTableName: true },
);

export default MapModule;
