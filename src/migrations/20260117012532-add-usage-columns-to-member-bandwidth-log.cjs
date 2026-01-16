"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("member_bandwidth_log", "usageRx", {
      type: Sequelize.BIGINT,
      allowNull: true,
      defaultValue: 0,
    });
    await queryInterface.addColumn("member_bandwidth_log", "usageTx", {
      type: Sequelize.BIGINT,
      allowNull: true,
      defaultValue: 0,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("member_bandwidth_log", "usageRx");
    await queryInterface.removeColumn("member_bandwidth_log", "usageTx");
  },
};
