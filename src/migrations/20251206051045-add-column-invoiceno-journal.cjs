"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("journal_voucher");
    if (!tableInfo.invoiceId) {
      await queryInterface.addColumn("journal_voucher", "invoiceId", {
        type: Sequelize.STRING,
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("journal_voucher", "invoiceId");
  },
};
