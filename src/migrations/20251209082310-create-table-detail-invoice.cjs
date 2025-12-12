'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('history_payment_detail', {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      title : {
        type : Sequelize.STRING,
        allowNull: true
      },
      amount : {
        type : Sequelize.FLOAT,
        allowNull : false,
      },
      description : {
        type : Sequelize.TEXT,
        allowNull: true
      },
      showInvoice : {
        type : Sequelize.BOOLEAN
      },
      inclusiveTax : {
        type : Sequelize.BOOLEAN
      },
      taxModuleId : {
        type: Sequelize.INTEGER,
        allowNull: true,
        references : {
          model : 'tax_module',
          key : 'id'
        },
        onDelete : 'SET NULL',
        onUpdate : 'CASCADE'
      },
      historyPaymentId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'history_payment',
          key: 'id',
        },
        onDelete: 'CASCADE',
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
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('history_payment_detail');
  }
};
