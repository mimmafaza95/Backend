"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("rekening_vendor", "isWaPaymentActive", {
      type: Sequelize.BOOLEAN,
      defaultValue: false,
      after: "transactionPin",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("rekening_vendor", "isWaPaymentActive");
  },
};
