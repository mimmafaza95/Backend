'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('member', 'taxable', {
      type: Sequelize.BOOLEAN,
      allowNull: true,
    });
    await queryInterface.addColumn('tax_module', 'showInvoice', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue : false
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('member', 'taxable');
    await queryInterface.removeColumn('tax_module', 'showInvoice');
  }
};
