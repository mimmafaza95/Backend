"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("member", "remotePort", {
      type: Sequelize.STRING,
      allowNull: true,
      defaultValue: "80",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("member", "remotePort");
  },
};
