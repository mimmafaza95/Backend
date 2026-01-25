import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";

const AiInstruction = db.define(
  "ai_instructions",
  {
    name: {
      type: DataTypes.STRING,
      defaultValue: "Wiku AI",
    },
    instructions: {
      type: DataTypes.TEXT("long"),
      allowNull: false,
      validate: {
        notEmpty: {
          msg: "Instruksi tidak boleh kosong",
        },
      },
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    companyInformationId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

AiInstruction.belongsTo(CompanyInformation, {
  foreignKey: "companyInformationId",
});

export default AiInstruction;
