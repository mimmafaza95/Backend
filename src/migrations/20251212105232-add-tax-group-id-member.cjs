'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('member', 'taxGroupId', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: 'tax_group',
        key: 'id'
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('member', 'taxGroupId');
  }
};
