"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("snmp_devices", "cpuUsage", {
      type: Sequelize.INTEGER,
      defaultValue: 0,
    });
    await queryInterface.addColumn("snmp_devices", "memoryUsage", {
      type: Sequelize.INTEGER,
      defaultValue: 0,
    });
    await queryInterface.addColumn("snmp_devices", "chassisTemp", {
      type: Sequelize.STRING(20),
      allowNull: true,
    });
    await queryInterface.addColumn("snmp_devices", "fanStatus", {
      type: Sequelize.STRING(50),
      allowNull: true,
    });
    await queryInterface.addColumn("snmp_devices", "uptime", {
      type: Sequelize.STRING(100),
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("snmp_devices", "cpuUsage");
    await queryInterface.removeColumn("snmp_devices", "memoryUsage");
    await queryInterface.removeColumn("snmp_devices", "chassisTemp");
    await queryInterface.removeColumn("snmp_devices", "fanStatus");
    await queryInterface.removeColumn("snmp_devices", "uptime");
  },
};
