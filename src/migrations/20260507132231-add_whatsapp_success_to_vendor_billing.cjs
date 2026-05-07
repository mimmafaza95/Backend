'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor_billing', 'isWhatsappSuccess', {
      type: Sequelize.BOOLEAN,
      defaultValue: false
    });
    await queryInterface.addColumn('vendor_billing', 'messageWhatsappSuccess', {
      type: Sequelize.TEXT('long'),
      allowNull: true
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendor_billing', 'isWhatsappSuccess');
    await queryInterface.removeColumn('vendor_billing', 'messageWhatsappSuccess');
  }
};
