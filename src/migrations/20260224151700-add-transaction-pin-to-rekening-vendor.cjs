"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("rekening_vendor", "transactionPin", {
      type: Sequelize.STRING,
      allowNull: true,
      after: "paymentMethodSelected",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("rekening_vendor", "transactionPin");
  },
};
