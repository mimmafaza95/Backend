'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor_odp', 'type', {
      type: Sequelize.STRING,
      allowNull: false,
      defaultValue : 'odp'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendor_odp', 'type');
  }
};
