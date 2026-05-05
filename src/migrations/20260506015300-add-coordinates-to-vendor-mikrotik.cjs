'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor_mikrotik', 'latitude', {
      type: Sequelize.STRING,
      allowNull: true
    });
    await queryInterface.addColumn('vendor_mikrotik', 'longitude', {
      type: Sequelize.STRING,
      allowNull: true
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendor_mikrotik', 'latitude');
    await queryInterface.removeColumn('vendor_mikrotik', 'longitude');
  }
};
