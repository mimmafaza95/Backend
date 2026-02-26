import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";

const VendorAppSetting = db.define(
  "vendor_app_settings",
  {
    companyInformationId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    appName: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    appLogo: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    pwaShortName: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    androidApkUrl: {
      type: DataTypes.STRING,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

VendorAppSetting.belongsTo(CompanyInformation, {
  foreignKey: "companyInformationId",
  onDelete: "cascade",
});
CompanyInformation.hasOne(VendorAppSetting, {
  foreignKey: "companyInformationId",
});

export default VendorAppSetting;
