import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";

const CompanyAttachment = db.define(
  "company_attachment",
  {
    companyInformationId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    imagePath: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    previewPath: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    fileName: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    fileSize: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    previewDocumentType: {
      type: DataTypes.STRING,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

CompanyAttachment.belongsTo(CompanyInformation, { onDelete: "CASCADE" });
CompanyInformation.hasMany(CompanyAttachment, { as: "attachments", foreignKey: "companyInformationId" });

export default CompanyAttachment;
