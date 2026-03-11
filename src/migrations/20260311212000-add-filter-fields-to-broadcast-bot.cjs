'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('broadcast_bot', 'filterBy', {
      type: Sequelize.STRING,
      defaultValue: 'wilayah',
      after: 'message'
    });
    await queryInterface.addColumn('broadcast_bot', 'monthYear', {
      type: Sequelize.STRING,
      allowNull: true,
      after: 'filterBy'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('broadcast_bot', 'filterBy');
    await queryInterface.removeColumn('broadcast_bot', 'monthYear');
  }
};
