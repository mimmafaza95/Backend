"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable("olt_scripts");
    if (!table.snmpDeviceId) {
      await queryInterface.addColumn("olt_scripts", "snmpDeviceId", {
        type: Sequelize.UUID,
        allowNull: true,
        references: {
          model: "snmp_devices",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("olt_scripts", "snmpDeviceId");
  },
};
