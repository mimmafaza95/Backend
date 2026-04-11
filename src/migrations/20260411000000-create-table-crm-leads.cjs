"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("crm_leads", {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
      },
      companyId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: "ID Company/Users yang jadi leads",
        references: {
          model: "users",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      assignedTo: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: "ID Sales (Users) yang ditugaskan",
        references: {
          model: "users",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      companyName: {
        type: Sequelize.STRING,
        allowNull: false,
        comment: "Nama company/leads",
      },
      contactPerson: {
        type: Sequelize.STRING,
        allowNull: true,
        comment: "Nama penanggung jawab",
      },
      whatsappNo: {
        type: Sequelize.STRING,
        allowNull: true,
        comment: "Nomor WhatsApp kontak",
      },
      email: {
        type: Sequelize.STRING,
        allowNull: true,
        comment: "Email company",
      },
      source: {
        type: Sequelize.ENUM("website", "referral", "whatsapp", "instagram", "facebook", "linkedin", "event", "cold_call", "lainnya"),
        defaultValue: "website",
        comment: "Sumber leads",
      },
      stage: {
        type: Sequelize.ENUM("baru", "dihubungi", "proposal", "negosiasi", "menang", "kalah"),
        defaultValue: "baru",
        comment: "Tahapan pipeline leads",
      },
      priority: {
        type: Sequelize.ENUM("rendah", "sedang", "tinggi", " Mendesak"),
        defaultValue: "sedang",
        comment: "Prioritas leads",
      },
      status: {
        type: Sequelize.ENUM("terbuka", "diproses", "konversi", "kalah", "diarsipkan"),
        defaultValue: "terbuka",
        comment: "Status leads",
      },
      notes: {
        type: Sequelize.TEXT,
        allowNull: true,
        comment: "Catatan dari sales",
      },
      expectedValue: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: true,
        comment: "Estimasi nilai deal (Rupiah)",
      },
      nextFollowUpDate: {
        type: Sequelize.DATE,
        allowNull: true,
        comment: "Jadwal follow-up berikutnya",
      },
      lastFollowUpDate: {
        type: Sequelize.DATE,
        allowNull: true,
        comment: "Tanggal follow-up terakhir",
      },
      followUpCount: {
        type: Sequelize.INTEGER,
        defaultValue: 0,
        comment: "Jumlah follow-up yang dilakukan",
      },
      convertedAt: {
        type: Sequelize.DATE,
        allowNull: true,
        comment: "Tanggal konversi jadi customer",
      },
      lostReason: {
        type: Sequelize.TEXT,
        allowNull: true,
        comment: "Alasan kalau leads kalah/lost",
      },
      createdBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: "User yang membuat leads",
        references: {
          model: "users",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.NOW,
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.NOW,
      },
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("crm_leads");
    // Clean up enum types
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_crm_leads_source"');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_crm_leads_stage"');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_crm_leads_priority"');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_crm_leads_status"');
  },
};
