import db from "../config/database.js";
import { DataTypes } from "sequelize";

const SalesTarget = db.define(
  "sales_target",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    salesId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: "ID Sales (Users) yang punya target",
    },
    periodType: {
      type: DataTypes.ENUM("monthly", "quarterly"),
      allowNull: false,
      comment: "Jenis periode: monthly atau quarterly",
    },
    periodStart: {
      type: DataTypes.DATE,
      allowNull: false,
      comment: "Tanggal mulai periode",
    },
    periodEnd: {
      type: DataTypes.DATE,
      allowNull: false,
      comment: "Tanggal akhir periode",
    },
    revenueTarget: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false,
      defaultValue: 0,
      comment: "Target revenue/penjualan",
    },
    leadsTarget: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: "Target jumlah leads",
    },
    conversionTarget: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
      comment: "Target jumlah konversi/deal",
    },
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "User yang membuat target",
    },
  },
  {
    tableName: "sales_targets",
    timestamps: true,
    createdAt: "createdAt",
    updatedAt: "updatedAt",
    indexes: [
      {
        fields: ["salesId"],
      },
      {
        fields: ["periodType", "periodStart", "periodEnd"],
      },
      {
        fields: ["salesId", "periodType", "periodStart"],
        unique: true,
      },
    ],
  }
);

export default SalesTarget;
