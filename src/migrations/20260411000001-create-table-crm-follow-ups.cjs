"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("crm_follow_ups", {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
      },
      leadId: {
        type: Sequelize.UUID,
        allowNull: false,
        comment: "ID Leads yang di-follow-up",
        references: {
          model: "crm_leads",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      salesId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: "ID Sales yang melakukan follow-up",
        references: {
          model: "users",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      type: {
        type: Sequelize.ENUM("whatsapp", "telepon", "email", "meeting", "lainnya"),
        defaultValue: "whatsapp",
        comment: "Jenis follow-up",
      },
      notes: {
        type: Sequelize.TEXT,
        allowNull: true,
        comment: "Hasil/catatan follow-up",
      },
      outcome: {
        type: Sequelize.ENUM("positif", "negatif", "tidak_ada_respons", "minta_callback", "tindak_lanjut"),
        allowNull: true,
        comment: "Hasil follow-up",
      },
      followUpDate: {
        type: Sequelize.DATE,
        defaultValue: Sequelize.NOW,
        comment: "Tanggal follow-up dilakukan",
      },
      nextAction: {
        type: Sequelize.TEXT,
        allowNull: true,
        comment: "Rencana tindak lanjut",
      },
      createdBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: "User yang mencatat follow-up",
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
    await queryInterface.dropTable("crm_follow_ups");
    // Clean up enum types
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_crm_follow_ups_type"');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_crm_follow_ups_outcome"');
  },
};
