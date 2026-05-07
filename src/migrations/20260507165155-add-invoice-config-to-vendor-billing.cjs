'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor_billing', 'invoiceConfig', {
      type: Sequelize.TEXT('long'),
      allowNull: true
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendor_billing', 'invoiceConfig');
  }
};
