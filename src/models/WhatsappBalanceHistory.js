import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";

const WhatsappBalanceHistory = db.define(
  "whatsapp_balance_history",
  {
    company_information_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
    },
    type: {
      type: DataTypes.ENUM("credit", "debit"),
      allowNull: false,
    },
    description: {
      type: DataTypes.STRING,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  }
);

WhatsappBalanceHistory.belongsTo(CompanyInformation, { foreignKey: "company_information_id" });
CompanyInformation.hasMany(WhatsappBalanceHistory, { foreignKey: "company_information_id" });

export default WhatsappBalanceHistory;
