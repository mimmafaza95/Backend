'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('tax_module', {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },

      name: {
        type: Sequelize.STRING,
        allowNull: false,
      },

      code: {
        type: Sequelize.STRING,
        allowNull: true
      },

      percentage: {
        type: Sequelize.FLOAT,
        allowNull: false,
      },

      calculationType: {
        type: Sequelize.ENUM('exclusive', 'inclusive', 'custom'),
        allowNull: false,
      },

      formula: {
        type: Sequelize.TEXT,
        allowNull: true,
      },

      isActive: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },

      description: {
        type: Sequelize.TEXT('long'),
        allowNull: true
      },

      showInvoice: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },

      // COA untuk mencatat beban pajak (jika pajak ditanggung perusahaan)
      expenseCoaId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'chart_of_account',
          key: 'id',
        },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },

      // COA untuk mencatat hutang pajak (jika pajak dibayar nanti)
      liabilityCoaId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'chart_of_account',
          key: 'id',
        },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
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

    // Tambahkan index optional
    await queryInterface.addIndex('tax_module', ['calculationType']);
    await queryInterface.addIndex('tax_module', ['expenseCoaId']);
    await queryInterface.addIndex('tax_module', ['liabilityCoaId']);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('tax_module');
  }
};
