"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn("snmp_devices", "vendor", {
      type: Sequelize.ENUM(
        "mikrotik",
        "zte",
        "huawei",
        "fiberhome",
        "hsgq",
        "other",
      ),
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn("snmp_devices", "vendor", {
      type: Sequelize.ENUM("mikrotik", "zte", "huawei", "fiberhome", "other"),
      allowNull: true,
    });
  },
};
