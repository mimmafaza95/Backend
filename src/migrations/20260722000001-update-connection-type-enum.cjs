"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(
      "ALTER TABLE snmp_devices MODIFY COLUMN connectionType ENUM('ssh','telnet','ssh_mikrotik','telnet_mikrotik','ssh_direct','telnet_direct') DEFAULT 'ssh'"
    );
    await queryInterface.sequelize.query(
      "UPDATE snmp_devices SET connectionType = 'ssh' WHERE connectionType = 'ssh_direct'"
    );
    await queryInterface.sequelize.query(
      "UPDATE snmp_devices SET connectionType = 'telnet' WHERE connectionType = 'telnet_direct'"
    );
    await queryInterface.changeColumn("snmp_devices", "ipAddress", {
      type: Sequelize.STRING(255),
      allowNull: false,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(
      "UPDATE snmp_devices SET connectionType = 'ssh_direct' WHERE connectionType = 'ssh'"
    );
    await queryInterface.sequelize.query(
      "UPDATE snmp_devices SET connectionType = 'telnet_direct' WHERE connectionType = 'telnet'"
    );
    await queryInterface.sequelize.query(
      "ALTER TABLE snmp_devices MODIFY COLUMN connectionType ENUM('ssh_mikrotik','telnet_mikrotik','ssh_direct','telnet_direct') DEFAULT 'ssh_direct'"
    );
    await queryInterface.changeColumn("snmp_devices", "ipAddress", {
      type: Sequelize.STRING(45),
      allowNull: false,
    });
  },
};
