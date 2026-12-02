import db from "../config/database.js";
import { DataTypes } from "sequelize";

const LandingGallery = db.define(
  "landing_gallery",
  {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    imagePath: { type: DataTypes.STRING(500), allowNull: false },
    caption: { type: DataTypes.STRING(255), allowNull: true },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    isLanding: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  { freezeTableName: true },
);

export default LandingGallery;
