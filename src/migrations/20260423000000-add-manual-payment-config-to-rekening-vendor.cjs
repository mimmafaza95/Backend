'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('rekening_vendor', 'manualPaymentConfig', {
      type: Sequelize.TEXT('long'),
      allowNull: true
    });

    await queryInterface.addColumn('rekening_vendor', 'defaultPaymentActive', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('rekening_vendor', 'manualPaymentConfig');
    await queryInterface.removeColumn('rekening_vendor', 'defaultPaymentActive');
  }
};
