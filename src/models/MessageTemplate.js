import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";

const MessageTemplate = db.define(
  "message_template",
  {
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        notEmpty: {
          msg: "Nama template wajib diisi",
        },
      },
    },
    type: {
      type: DataTypes.ENUM("PENDING", "SUCCESS", "CANCEL", "FAILED", "CUSTOM"),
      allowNull: false,
      defaultValue: "CUSTOM",
      validate: {
        notEmpty: {
          msg: "Tipe template wajib diisi",
        },
      },
    },
    content: {
      type: DataTypes.TEXT("long"),
      allowNull: false,
      validate: {
        notEmpty: {
          msg: "Konten pesan wajib diisi",
        },
      },
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    isDefault: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
  },
  {
    freezeTableName: true,
  },
);

MessageTemplate.belongsTo(CompanyInformation, { onDelete: "CASCADE" });
CompanyInformation.hasMany(MessageTemplate);

export default MessageTemplate;
