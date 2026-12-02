"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("status_task", "taskGroupId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addIndex("status_task", ["taskGroupId"]);
  },
  async down(queryInterface) {
    await queryInterface.removeIndex("status_task", ["taskGroupId"]);
    await queryInterface.removeColumn("status_task", "taskGroupId");
  },
};
