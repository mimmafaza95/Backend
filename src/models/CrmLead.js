import db from "../config/database.js";
import { DataTypes } from "sequelize";

const CrmLead = db.define(
  "crm_lead",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    companyId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "ID Company/Users yang jadi leads",
    },
    assignedTo: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "ID Sales (Users) yang ditugaskan",
    },
    companyName: {
      type: DataTypes.STRING,
      allowNull: false,
      comment: "Nama company/leads",
    },
    contactPerson: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "Nama penanggung jawab",
    },
    whatsappNo: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "Nomor WhatsApp kontak",
    },
    email: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "Email company",
    },
    source: {
      type: DataTypes.ENUM("website", "referral", "whatsapp", "instagram", "facebook", "linkedin", "event", "cold_call", "lainnya"),
      defaultValue: "website",
      comment: "Sumber leads",
    },
    stage: {
      type: DataTypes.ENUM("baru", "dihubungi", "proposal", "negosiasi", "menang", "kalah"),
      defaultValue: "baru",
      comment: "Tahapan pipeline leads",
    },
    priority: {
      type: DataTypes.ENUM("rendah", "sedang", "tinggi", " Mendesak"),
      defaultValue: "sedang",
      comment: "Prioritas leads",
    },
    status: {
      type: DataTypes.ENUM("terbuka", "diproses", "konversi", "kalah", "diarsipkan"),
      defaultValue: "terbuka",
      comment: "Status leads",
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: "Catatan dari sales",
    },
    expectedValue: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: true,
      comment: "Estimasi nilai deal (Rupiah)",
    },
    nextFollowUpDate: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: "Jadwal follow-up berikutnya",
    },
    lastFollowUpDate: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: "Tanggal follow-up terakhir",
    },
    followUpCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      comment: "Jumlah follow-up yang dilakukan",
    },
    convertedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: "Tanggal konversi jadi customer",
    },
    lostReason: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: "Alasan kalau leads kalah/lost",
    },
    createdBy: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "User yang membuat leads",
    },
  },
  {
    freezeTableName: true,
    tableName: "crm_leads",
  }
);

export default CrmLead;
