"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("member", "installationFee", {
      type: Sequelize.DECIMAL(15, 2),
      defaultValue: 0,
    });
    await queryInterface.addColumn("member", "coaAccountId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("member", "installationFee");
    await queryInterface.removeColumn("member", "coaAccountId");
  },
};
