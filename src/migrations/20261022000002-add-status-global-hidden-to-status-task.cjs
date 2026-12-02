"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("status_task", "statusGlobalId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("status_task", "hidden", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addIndex("status_task", ["taskGroupId", "statusGlobalId"]);
  },
  async down(queryInterface) {
    await queryInterface.removeIndex("status_task", ["taskGroupId", "statusGlobalId"]);
    await queryInterface.removeColumn("status_task", "statusGlobalId");
    await queryInterface.removeColumn("status_task", "hidden");
  },
};
