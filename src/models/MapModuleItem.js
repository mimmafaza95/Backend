import db from "../config/database.js";
import { DataTypes } from "sequelize";

const MapModuleItem = db.define(
  "map_module_items",
  {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    mapModuleId: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(150), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    imagePath: { type: DataTypes.STRING(500), allowNull: true },
    latitude: { type: DataTypes.STRING(50), allowNull: true },
    longitude: { type: DataTypes.STRING(50), allowNull: true },
    relatedType: { type: DataTypes.STRING(100), allowNull: true },
    relatedId: { type: DataTypes.INTEGER, allowNull: true },
  },
  { freezeTableName: true },
);

export default MapModuleItem;
