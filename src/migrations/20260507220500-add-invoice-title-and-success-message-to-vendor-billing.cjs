'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Add invoiceTitle if not exists
    const tableInfo = await queryInterface.describeTable('vendor_billing');
    
    if (!tableInfo.invoiceTitle) {
      await queryInterface.addColumn('vendor_billing', 'invoiceTitle', {
        type: Sequelize.STRING,
        allowNull: true
      });
    }

    if (!tableInfo.successMessage) {
      await queryInterface.addColumn('vendor_billing', 'successMessage', {
        type: Sequelize.TEXT('long'),
        allowNull: true
      });
    }
    
    // Also ensure invoiceNote and invoiceFooter are there (just in case)
    if (!tableInfo.invoiceNote) {
      await queryInterface.addColumn('vendor_billing', 'invoiceNote', {
        type: Sequelize.TEXT('long'),
        allowNull: true
      });
    }
    if (!tableInfo.invoiceFooter) {
      await queryInterface.addColumn('vendor_billing', 'invoiceFooter', {
        type: Sequelize.TEXT('long'),
        allowNull: true
      });
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendor_billing', 'invoiceTitle');
    await queryInterface.removeColumn('vendor_billing', 'successMessage');
    // We keep invoiceNote and invoiceFooter as they might have existed before
  }
};
