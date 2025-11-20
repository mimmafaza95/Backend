'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('voucher_generator', 'limitUptime', {
      type: Sequelize.STRING,
      allowNull: true
    });
    await queryInterface.addColumn('vendor_voucher', 'limitUptime', {
      type: Sequelize.STRING,
      allowNull: true
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('voucher_generator', 'limitUptime');
    await queryInterface.removeColumn('vendor_voucher', 'limitUptime');
  }
};
