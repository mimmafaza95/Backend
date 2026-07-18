"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("snmp_devices", "connectionType", {
      type: Sequelize.ENUM("ssh", "telnet"),
      defaultValue: "ssh",
    });
    await queryInterface.addColumn("snmp_devices", "telnetUsername", {
      type: Sequelize.STRING(100),
      allowNull: true,
    });
    await queryInterface.addColumn("snmp_devices", "telnetPassword", {
      type: Sequelize.STRING(255),
      allowNull: true,
    });
    await queryInterface.addColumn("snmp_devices", "telnetPort", {
      type: Sequelize.INTEGER,
      defaultValue: 22,
    });
    await queryInterface.addColumn("snmp_devices", "telnetEnablePassword", {
      type: Sequelize.STRING(255),
      allowNull: true,
    });
    await queryInterface.addColumn("snmp_devices", "vendorMikrotikId", {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "vendor_mikrotik",
        key: "id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("snmp_devices", "vendorMikrotikId");
    await queryInterface.removeColumn("snmp_devices", "telnetEnablePassword");
    await queryInterface.removeColumn("snmp_devices", "telnetPort");
    await queryInterface.removeColumn("snmp_devices", "telnetPassword");
    await queryInterface.removeColumn("snmp_devices", "telnetUsername");
    await queryInterface.removeColumn("snmp_devices", "connectionType");
  },
};
