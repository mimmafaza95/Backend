import db from "../config/database.js";
import { DataTypes } from "sequelize";

const LandingTeamMember = db.define(
  "landing_team_members",
  {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(100), allowNull: false },
    position: { type: DataTypes.STRING(100), allowNull: true },
    photo: { type: DataTypes.STRING(500), allowNull: true },
    socialLink: { type: DataTypes.STRING(255), allowNull: true },
    whatsapp: { type: DataTypes.STRING(50), allowNull: true },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    isLanding: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  },
  { freezeTableName: true },
);

export default LandingTeamMember;
