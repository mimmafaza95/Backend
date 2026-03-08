import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";
import InventoryItem from "./InventoryItem.js";
import Member from "./Member.js";
import CompanyInformation from "./CompanyInformation.js";

const InventoryStock = db.define(
  "inventory_stocks",
  {
    itemId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    companyId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    ownerId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    memberId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    serialNumber: {
      type: DataTypes.STRING,
    },
    macAddress: {
      type: DataTypes.STRING,
    },
    condition: {
      type: DataTypes.ENUM("new", "used", "broken"),
      defaultValue: "new",
    },
    status: {
      type: DataTypes.ENUM("ready", "deployed", "maintenance", "lost"),
      defaultValue: "ready",
    },
    quantity: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 1.0,
    },
    buyPrice: {
      type: DataTypes.DECIMAL(15, 2),
      defaultValue: 0,
    },
  },
  {
    freezeTableName: true,
  },
);

InventoryStock.belongsTo(InventoryItem, {
  foreignKey: "itemId",
  onDelete: "CASCADE",
});
InventoryItem.hasMany(InventoryStock, { foreignKey: "itemId", as: "stocks" });

InventoryStock.belongsTo(CompanyInformation, {
  foreignKey: "companyId",
  onDelete: "CASCADE",
});
InventoryStock.belongsTo(Users, {
  as: "Owner",
  foreignKey: "ownerId",
  onDelete: "SET NULL",
});
InventoryStock.belongsTo(Member, {
  foreignKey: "memberId",
  onDelete: "SET NULL",
});
Member.hasOne(InventoryStock, {
  foreignKey: "memberId",
});
export default InventoryStock;
