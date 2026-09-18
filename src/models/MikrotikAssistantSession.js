import db from "../config/database.js";
import { DataTypes } from "sequelize";
import VendorMikrotik from "./VendorMikrotik.js";
import Users from "./Users.js";

const MikrotikAssistantSession = db.define(
  "mikrotik_assistant_session",
  {
    vendorMikrotikId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    title: {
      type: DataTypes.STRING,
      defaultValue: "Percakapan Baru",
    },
  },
  {
    freezeTableName: true,
  },
);

MikrotikAssistantSession.belongsTo(VendorMikrotik, {
  foreignKey: "vendorMikrotikId",
  onDelete: "CASCADE",
});
MikrotikAssistantSession.belongsTo(Users, {
  foreignKey: "userId",
  onDelete: "CASCADE",
});

export default MikrotikAssistantSession;
