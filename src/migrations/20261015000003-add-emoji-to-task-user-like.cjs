"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("task_user_like", "emoji", {
      type: Sequelize.STRING(16),
      allowNull: true,
      defaultValue: "👍",
    });
    await queryInterface.sequelize.query(
      "UPDATE task_user_like SET emoji = '👍' WHERE emoji IS NULL",
    );
  },
  async down(queryInterface) {
    await queryInterface.removeColumn("task_user_like", "emoji");
  },
};
