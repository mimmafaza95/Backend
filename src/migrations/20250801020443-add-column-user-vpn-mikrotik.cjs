'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor_mikrotik', 'usernameVpn', {
      type: Sequelize.TEXT('long'),
      allowNull: true,
    });

    await queryInterface.addColumn('vendor_mikrotik', 'passwordVpn', {
      type: Sequelize.TEXT('long'),
      allowNull: true,
    });
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.removeColumn('usernameVpn', 'vendor_mikrotik');
    await queryInterface.removeColumn('passwordVpn', 'vendor_mikrotik');
  }
};
