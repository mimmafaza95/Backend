"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("history_payment", "amountReceived", {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null,
      after: "adminFee",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("history_payment", "amountReceived");
  },
};
