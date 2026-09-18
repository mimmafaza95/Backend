import db from "../config/database.js";
import { DataTypes } from "sequelize";
import MikrotikAssistantSession from "./MikrotikAssistantSession.js";

const MikrotikAssistantMessage = db.define(
  "mikrotik_assistant_message",
  {
    sessionId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    role: {
      type: DataTypes.ENUM("user", "assistant"),
      allowNull: false,
    },
    content: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    recommendations: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    meta: {
      type: DataTypes.JSON,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

MikrotikAssistantMessage.belongsTo(MikrotikAssistantSession, {
  foreignKey: "sessionId",
  onDelete: "CASCADE",
});
MikrotikAssistantSession.hasMany(MikrotikAssistantMessage, {
  foreignKey: "sessionId",
  onDelete: "CASCADE",
});

export default MikrotikAssistantMessage;
