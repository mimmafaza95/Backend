import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";

const SupportTicket = db.define(
  "support_ticket",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
      primaryKey: true,
    },
    subject: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("queued", "active", "resolved", "closed"),
      defaultValue: "queued",
      allowNull: false,
    },
    queueOrder: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      unique: true,
    },
  },
  {
    freezeTableName: true,
  },
);

SupportTicket.belongsTo(CompanyInformation, {
  foreignKey: "companyId",
  onDelete: "CASCADE",
});
CompanyInformation.hasMany(SupportTicket, { foreignKey: "companyId" });

export default SupportTicket;
