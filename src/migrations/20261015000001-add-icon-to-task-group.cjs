"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("task_group", "icon", {
      type: Sequelize.STRING(50),
      allowNull: true,
    });
  },
  async down(queryInterface) {
    await queryInterface.removeColumn("task_group", "icon");
  },
};
