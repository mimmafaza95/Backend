"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.renameColumn(
      "history_payment",
      "amountReceived",
      "gatewayFee",
    );
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.renameColumn(
      "history_payment",
      "gatewayFee",
      "amountReceived",
    );
  },
};
