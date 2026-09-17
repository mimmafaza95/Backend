import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";

const CompanySetting = db.define(
  "company_setting",
  {
    companyInformationId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    billingDate: {
      type: DataTypes.INTEGER,
      defaultValue: 15,
    },
    billingType: {
      type: DataTypes.STRING,
      defaultValue: "fixed",
    },
    dueDateInterval: {
      type: DataTypes.INTEGER,
      defaultValue: 5,
    },
    isolirInterval: {
      type: DataTypes.INTEGER,
      defaultValue: 3,
    },
    createInvoice: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    uniqueCodes: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    autoSuspend: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    // Layanan (biodata)
    mikrotikId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    memberType: {
      type: DataTypes.STRING,
      defaultValue: "ppoe",
    },
    vendorPackageId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    price: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    username: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    accountPassword: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    profile: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    vendorRegionId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    vendorOdpId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    odpPort: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    taxable: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    inclusiveTax: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    taxMasterId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    discountMasterId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    installationFee: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    coaAccountId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    inventoryItemId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    inventoryStockId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    nik: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    customerType: {
      type: DataTypes.STRING,
      defaultValue: "bisnis",
    },
    registeredDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    installationDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    imageHome: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

CompanySetting.belongsTo(CompanyInformation, { onDelete: "CASCADE" });
CompanyInformation.hasOne(CompanySetting, { as: "setting", foreignKey: "companyInformationId" });

export default CompanySetting;
