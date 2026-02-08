"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("snmp_onus", "memberId", {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "member",
        key: "id",
      },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("snmp_onus", "memberId");
  },
};
