"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("status_task", "sortOrder", {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
    await queryInterface.sequelize.query("UPDATE status_task SET sortOrder = id");
  },
  async down(queryInterface) {
    await queryInterface.removeColumn("status_task", "sortOrder");
  },
};
