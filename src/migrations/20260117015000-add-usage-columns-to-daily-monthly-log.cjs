"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    // Add columns to member_bandwidth_log_daily
    await queryInterface.addColumn("member_bandwidth_log_daily", "usageRx", {
      type: Sequelize.BIGINT,
      allowNull: true,
      defaultValue: 0,
    });
    await queryInterface.addColumn("member_bandwidth_log_daily", "usageTx", {
      type: Sequelize.BIGINT,
      allowNull: true,
      defaultValue: 0,
    });

    // Add columns to member_bandwidth_log_monthly
    await queryInterface.addColumn("member_bandwidth_log_monthly", "usageRx", {
      type: Sequelize.BIGINT,
      allowNull: true,
      defaultValue: 0,
    });
    await queryInterface.addColumn("member_bandwidth_log_monthly", "usageTx", {
      type: Sequelize.BIGINT,
      allowNull: true,
      defaultValue: 0,
    });
  },

  async down(queryInterface, Sequelize) {
    // Remove columns from member_bandwidth_log_daily
    await queryInterface.removeColumn("member_bandwidth_log_daily", "usageRx");
    await queryInterface.removeColumn("member_bandwidth_log_daily", "usageTx");

    // Remove columns from member_bandwidth_log_monthly
    await queryInterface.removeColumn(
      "member_bandwidth_log_monthly",
      "usageRx"
    );
    await queryInterface.removeColumn(
      "member_bandwidth_log_monthly",
      "usageTx"
    );
  },
};
