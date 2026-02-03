import { DataTypes } from "sequelize";
import db from "../config/database.js";
import CompanyInformation from "./CompanyInformation.js";

const DiscountMasters = db.define(
  "discount_masters",
  {
    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
      comment: "Nama diskon",
    },

    description: {
      type: DataTypes.STRING(255),
      allowNull: true,
      comment: "Deskripsi diskon",
    },

    /**
     * ===== Discount Type =====
     * percentage: diskon dalam persen (e.g. 10%)
     * fixed: diskon nominal tetap (e.g. Rp 50.000)
     */
    discountType: {
      type: DataTypes.ENUM("percentage", "fixed"),
      allowNull: false,
      defaultValue: "percentage",
      comment: "Tipe diskon: percentage atau fixed",
    },

    /**
     * ===== Discount Value =====
     * Jika percentage: nilai 0-100
     * Jika fixed: nilai nominal dalam rupiah
     */
    discountValue: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false,
      defaultValue: 0,
      comment: "Nilai diskon (persen atau nominal)",
    },

    /**
     * ===== Period =====
     * Periode berlaku diskon (opsional)
     */
    startDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
      comment: "Tanggal mulai berlaku",
    },

    endDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
      comment: "Tanggal berakhir",
    },

    /**
     * ===== Durasi =====
     * Durasi diskon untuk pelanggan baru (dalam bulan)
     * null = selamanya
     */
    durationMonths: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "Durasi diskon dalam bulan (null = selamanya)",
    },

    isActive: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
  },
  {
    freezeTableName: true,
  },
);

DiscountMasters.belongsTo(CompanyInformation, { onDelete: "CASCADE" });
CompanyInformation.hasMany(DiscountMasters);

export default DiscountMasters;
