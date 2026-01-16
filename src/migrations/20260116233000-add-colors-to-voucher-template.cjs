"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("voucher_template");

    if (!tableInfo.colors) {
      await queryInterface.addColumn("voucher_template", "colors", {
        type: Sequelize.TEXT("long"),
        allowNull: true,
        comment:
          "JSON object storing color palette (header, text, bg, accent, border)",
      });
    }
  },

  async down(queryInterface, Sequelize) {
    try {
      await queryInterface.removeColumn("voucher_template", "colors");
    } catch (e) {
      // ignore if column doesn't exist
    }
  },
};
