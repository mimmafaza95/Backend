"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("rekening_vendor", "feePolicy", {
      type: Sequelize.STRING,
      defaultValue: "full",
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("rekening_vendor", "feePolicy");
  },
};
