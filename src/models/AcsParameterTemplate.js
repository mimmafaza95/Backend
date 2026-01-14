import { DataTypes } from "sequelize";
import db from "../config/database.js";
import CompanyInformation from "./CompanyInformation.js";
import DeviceAcs from "./DeviceAcs.js";

const AcsParameterTemplate = db.define(
  "acs_parameter_template",
  {
    parameterPath: {
      type: DataTypes.STRING(500),
      allowNull: false,
      validate: {
        notEmpty: {
          msg: "Parameter path wajib di isi",
        },
      },
    },
    label: {
      type: DataTypes.STRING(255),
      allowNull: false,
      validate: {
        notEmpty: {
          msg: "Label wajib di isi",
        },
      },
    },
    scope: {
      type: DataTypes.ENUM("global", "device"),
      allowNull: false,
      defaultValue: "global",
    },
    isDefault: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    isEditable: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    sortOrder: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    category: {
      type: DataTypes.STRING(100),
      allowNull: true,
      comment: "Kategori parameter: ringkasan, network, wifi, dll",
    },
    isArray: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: "True jika parameter adalah array/list",
    },
    basePath: {
      type: DataTypes.STRING(500),
      allowNull: true,
      comment: "Base path untuk array parameter",
    },
    fieldMappings: {
      type: DataTypes.JSON,
      allowNull: true,
      comment: "Field mapping untuk array items",
    },
    displayTemplate: {
      type: DataTypes.STRING(100),
      allowNull: false,
      defaultValue: "card",
      comment: "Display template: card, list, table",
    },
  },
  {
    freezeTableName: true,
  }
);

AcsParameterTemplate.belongsTo(CompanyInformation, { onDelete: "CASCADE" });
AcsParameterTemplate.belongsTo(DeviceAcs, {
  foreignKey: "deviceAcsId",
  onDelete: "CASCADE",
  allowNull: true,
});

export default AcsParameterTemplate;
