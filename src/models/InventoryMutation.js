import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";
import InventoryItem from "./InventoryItem.js";
import InventoryStock from "./InventoryStock.js";
import CompanyInformation from "./CompanyInformation.js";

const InventoryMutation = db.define(
  "inventory_mutations",
  {
    companyId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    itemId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    stockId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    batchId: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    fromOwnerId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    toOwnerId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    type: {
      type: DataTypes.ENUM(
        "purchase",
        "transfer",
        "deploy",
        "return",
        "adjustment",
      ),
      allowNull: false,
    },
    description: {
      type: DataTypes.STRING,
    },
  },
  {
    freezeTableName: true,
  },
);

InventoryMutation.belongsTo(CompanyInformation, {
  foreignKey: "companyId",
  onDelete: "CASCADE",
});
InventoryMutation.belongsTo(InventoryItem, {
  foreignKey: "itemId",
  onDelete: "CASCADE",
});
InventoryMutation.belongsTo(InventoryStock, {
  foreignKey: "stockId",
  onDelete: "CASCADE",
});
InventoryMutation.belongsTo(Users, {
  as: "FromOwner",
  foreignKey: "fromOwnerId",
  onDelete: "SET NULL",
});
InventoryMutation.belongsTo(Users, {
  as: "ToOwner",
  foreignKey: "toOwnerId",
  onDelete: "SET NULL",
});

export default InventoryMutation;
