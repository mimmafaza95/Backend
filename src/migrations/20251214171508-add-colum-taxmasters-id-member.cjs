'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('member', 'taxMastersId', {
      type: Sequelize.BIGINT,
      allowNull: true,
      references: {
        model: 'tax_masters',
        key: 'id'
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });

    await queryInterface.addColumn('member', 'taxable', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false
    });

    await queryInterface.addColumn('member', 'inclusiveTax', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('member', 'taxable');
    await queryInterface.removeColumn('member', 'inclusiveTax');
    await queryInterface.removeColumn('member', 'taxMastersId');
  }
};
