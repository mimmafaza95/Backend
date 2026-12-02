"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("member_monitoring_config", "scope", {
      type: Sequelize.STRING,
      allowNull: false,
      defaultValue: "customer",
      comment: "customer | mitra",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("member_monitoring_config", "scope");
  },
};
