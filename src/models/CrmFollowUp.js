import db from "../config/database.js";
import { DataTypes } from "sequelize";

const CrmFollowUp = db.define(
  "crm_follow_up",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    leadId: {
      type: DataTypes.UUID,
      allowNull: false,
      comment: "ID Leads yang di-follow-up",
    },
    salesId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "ID Sales yang melakukan follow-up",
    },
    type: {
      type: DataTypes.ENUM("whatsapp", "telepon", "email", "meeting", "lainnya"),
      defaultValue: "whatsapp",
      comment: "Jenis follow-up",
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: "Hasil/catatan follow-up",
    },
    outcome: {
      type: DataTypes.ENUM("positif", "negatif", "tidak_ada_respons", "minta_callback", "tindak_lanjut"),
      allowNull: true,
      comment: "Hasil follow-up",
    },
    followUpDate: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
      comment: "Tanggal follow-up dilakukan",
    },
    nextAction: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: "Rencana tindak lanjut",
    },
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "User yang mencatat follow-up",
    },
  },
  {
    freezeTableName: true,
    tableName: "crm_follow_ups",
  }
);

export default CrmFollowUp;
