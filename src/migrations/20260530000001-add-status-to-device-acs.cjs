'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('device_acs', 'status', {
      type: Sequelize.ENUM('aktif', 'nonaktif'),
      defaultValue: 'aktif',
      allowNull: false,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('device_acs', 'status');
  },
};
