'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor_billing', 'invoiceNote', {
      type: Sequelize.TEXT('long'),
      allowNull: true
    });
    await queryInterface.addColumn('vendor_billing', 'invoiceFooter', {
      type: Sequelize.TEXT('long'),
      allowNull: true
    });
    await queryInterface.addColumn('vendor_billing', 'invoiceTitle', {
      type: Sequelize.STRING,
      allowNull: true
    });
    await queryInterface.addColumn('vendor_billing', 'successMessage', {
      type: Sequelize.TEXT('long'),
      allowNull: true
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendor_billing', 'invoiceNote');
    await queryInterface.removeColumn('vendor_billing', 'invoiceFooter');
    await queryInterface.removeColumn('vendor_billing', 'invoiceTitle');
    await queryInterface.removeColumn('vendor_billing', 'successMessage');
  }
};
