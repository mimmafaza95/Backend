"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("user_permissions", "canSendWa", {
      type: Sequelize.BOOLEAN,
      defaultValue: false,
      allowNull: true,
      comment: "Izin untuk mengirim notifikasi WhatsApp kepada pelanggan",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("user_permissions", "canSendWa");
  },
};
