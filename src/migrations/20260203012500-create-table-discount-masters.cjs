"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("discount_masters", {
      id: {
        type: Sequelize.BIGINT,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },

      name: {
        type: Sequelize.STRING(100),
        allowNull: false,
        comment: "Nama diskon",
      },

      description: {
        type: Sequelize.STRING(255),
        allowNull: true,
        comment: "Deskripsi diskon",
      },

      /**
       * ===== Discount Type =====
       * percentage: diskon dalam persen (e.g. 10%)
       * fixed: diskon nominal tetap (e.g. Rp 50.000)
       */
      discountType: {
        type: Sequelize.ENUM("percentage", "fixed"),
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
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
        comment: "Nilai diskon (persen atau nominal)",
      },

      /**
       * ===== Period =====
       * Periode berlaku diskon (opsional)
       */
      startDate: {
        type: Sequelize.DATEONLY,
        allowNull: true,
        comment: "Tanggal mulai berlaku",
      },

      endDate: {
        type: Sequelize.DATEONLY,
        allowNull: true,
        comment: "Tanggal berakhir",
      },

      /**
       * ===== Durasi =====
       * Durasi diskon untuk pelanggan baru (dalam bulan)
       * null = selamanya
       */
      durationMonths: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: "Durasi diskon dalam bulan (null = selamanya)",
      },

      isActive: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },

      /**
       * ===== Multi Company =====
       */
      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "company_information",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },

      /**
       * ===== Timestamps =====
       */
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
      },

      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
      },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("discount_masters");
  },
};
