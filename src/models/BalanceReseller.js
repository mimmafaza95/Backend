import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";
import Vendor from "./Vendor.js";

const BalanceReseller = db.define(
  "balance_reseller",
  {
    balance: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    userId: {
      type: DataTypes.INTEGER,
      references: {
        model: Users,
        key: "id",
      },
    },
    vendorId: {
      type: DataTypes.INTEGER,
      references: {
        model: Vendor,
        key: "id",
      },
    },
  },
  {
    freezeTableName: true,
  },
);

BalanceReseller.belongsTo(Users, { foreignKey: "userId", as: "reseller" });
BalanceReseller.belongsTo(Vendor, { foreignKey: "vendorId", as: "vendor" });
Users.hasMany(BalanceReseller, { foreignKey: "userId" });
Vendor.hasMany(BalanceReseller, { foreignKey: "vendorId" });

export default BalanceReseller;
