"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("history_payment", "platformFee", {
      type: Sequelize.INTEGER,
      defaultValue: 1500,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("history_payment", "platformFee");
  },
};
