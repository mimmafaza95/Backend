'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('tax_group_items', {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      taxModuleId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'tax_module',
          key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      taxGroupId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'tax_group',
          key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      sequence : {
        type: Sequelize.INTEGER,
        allowNull : true
      },
      showInvoice : {
        type : Sequelize.BOOLEAN
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('tax_group_items');
  }
};
