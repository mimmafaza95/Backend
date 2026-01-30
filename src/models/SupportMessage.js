import db from "../config/database.js";
import { DataTypes } from "sequelize";
import SupportTicket from "./SupportTicket.js";

const SupportMessage = db.define(
  "support_message",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
      primaryKey: true,
    },
    senderRole: {
      type: DataTypes.ENUM("company", "ai", "admin"),
      allowNull: false,
    },
    senderId: {
      type: DataTypes.STRING, // Can be UserId or 'AI'
      allowNull: true,
    },
    content: {
      type: DataTypes.TEXT("long"),
      allowNull: false,
    },
  },
  {
    freezeTableName: true,
  },
);

SupportMessage.belongsTo(SupportTicket, {
  foreignKey: "ticketId",
  onDelete: "CASCADE",
});
SupportTicket.hasMany(SupportMessage, { foreignKey: "ticketId" });

export default SupportMessage;
