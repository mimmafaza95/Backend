'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Add taskType column
    await queryInterface.addColumn('task_management', 'taskType', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    // Add registrationData column
    await queryInterface.addColumn('task_management', 'registrationData', {
      type: Sequelize.JSON,
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('task_management', 'taskType');
    await queryInterface.removeColumn('task_management', 'registrationData');
  }
};
