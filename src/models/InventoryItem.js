import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";
import ChartOfAccount from "./ChartOfAccount.js";
import Vendor from "./Vendor.js";

const InventoryItem = db.define(
  "inventory_items",
  {
    companyId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    coaId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    vendorId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    category: {
      type: DataTypes.STRING,
    },
    sku: {
      type: DataTypes.STRING,
    },
    unit: {
      type: DataTypes.STRING,
      defaultValue: "pcs",
    },
    description: {
      type: DataTypes.TEXT,
    },
  },
  {
    freezeTableName: true,
  },
);

InventoryItem.belongsTo(CompanyInformation, {
  foreignKey: "companyId",
  onDelete: "CASCADE",
});
InventoryItem.belongsTo(ChartOfAccount, {
  foreignKey: "coaId",
  onDelete: "SET NULL",
});
InventoryItem.belongsTo(Vendor, {
  foreignKey: "vendorId",
  onDelete: "SET NULL",
});

export default InventoryItem;
