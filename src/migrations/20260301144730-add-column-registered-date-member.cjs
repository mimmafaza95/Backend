"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("member", "registeredDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
      comment: "Tanggal mulai mendaftar pelanggan",
    });
    await queryInterface.addColumn("member", "installationDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
      comment: "Tanggal internet aktif/terpasang",
    });
    await queryInterface.addColumn("member", "customerType", {
      type: Sequelize.STRING,
      allowNull: true,
      defaultValue: "personal",
      comment: "Tipe pelanggan (Personal, Business, dll)",
    });
    await queryInterface.addColumn("member", "salesId", {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "users",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
      comment: "ID Sales dari tabel users",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("member", "registeredDate");
    await queryInterface.removeColumn("member", "installationDate");
    await queryInterface.removeColumn("member", "customerType");
    await queryInterface.removeColumn("member", "salesId");
  },
};
