"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("member_monitoring_config");

    if (!tableInfo.isToastDown) {
      await queryInterface.addColumn("member_monitoring_config", "isToastDown", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
    if (!tableInfo.isToastUp) {
      await queryInterface.addColumn("member_monitoring_config", "isToastUp", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    try {
      await queryInterface.removeColumn("member_monitoring_config", "isToastDown");
      await queryInterface.removeColumn("member_monitoring_config", "isToastUp");
    } catch (e) {
      // ignore if column doesn't exist
    }
  },
};
