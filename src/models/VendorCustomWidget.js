import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import CompanyInformation from "./CompanyInformation.js";

const VendorCustomWidget = db.define(
  "vendor_custom_widgets",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    vendorId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    companyInformationId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
      validate: {
        notEmpty: {
          msg: "Nama widget wajib diisi",
        },
      },
    },
    widgetType: {
      type: DataTypes.ENUM("counter", "chart", "list"),
      allowNull: false,
      defaultValue: "counter",
    },
    sourceModel: {
      type: DataTypes.STRING(50),
      allowNull: false,
      validate: {
        notEmpty: {
          msg: "Source model wajib diisi",
        },
      },
    },
    aggregationType: {
      type: DataTypes.ENUM("count", "sum", "avg"),
      allowNull: true,
      defaultValue: "count",
    },
    aggregationColumn: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    dateFilterType: {
      type: DataTypes.ENUM(
        "today",
        "this_week",
        "this_month",
        "this_year",
        "custom",
        "all",
      ),
      allowNull: true,
      defaultValue: "this_month",
    },
    dateColumn: {
      type: DataTypes.STRING(50),
      allowNull: true,
      defaultValue: "createdAt",
    },
    chartType: {
      type: DataTypes.ENUM("line", "bar", "pie", "doughnut"),
      allowNull: true,
    },
    chartGroupBy: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    listColumns: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    listLimit: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 5,
    },
    listSortColumn: {
      type: DataTypes.STRING(50),
      allowNull: true,
      defaultValue: "createdAt",
    },
    listSortDirection: {
      type: DataTypes.ENUM("asc", "desc"),
      allowNull: true,
      defaultValue: "desc",
    },
    additionalFilters: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    displayConfig: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    position: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    colSpan: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
  },
  {
    freezeTableName: true,
    timestamps: true,
  },
);

// Relationships
VendorCustomWidget.belongsTo(Vendor, {
  foreignKey: "vendorId",
  onDelete: "CASCADE",
});
Vendor.hasMany(VendorCustomWidget, { foreignKey: "vendorId" });

VendorCustomWidget.belongsTo(CompanyInformation, {
  foreignKey: "companyInformationId",
  onDelete: "CASCADE",
});
CompanyInformation.hasMany(VendorCustomWidget, {
  foreignKey: "companyInformationId",
});

export default VendorCustomWidget;
