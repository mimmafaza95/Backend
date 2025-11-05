'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.createTable('vendor_voucher_comment', {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      historyPaymentId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references : {
          key : 'id',
          model : 'history_payment'
        },
        onDelete : 'CASCADE',
        onUpdate : 'CASCADE'
      },
      name: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      vendorVoucherId: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      vendorId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references : {
          key : 'id',
          model : 'vendor'
        },
        onDelete : 'CASCADE',
        onUpdate : 'CASCADE'
      },
      message : {
        type: Sequelize.TEXT('long'),
        allowNull : true,
      },
      rating : {
        type: Sequelize.INTEGER,
        allowNull: false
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

  async down (queryInterface, Sequelize) {
    await queryInterface.dropTable('vendor_voucher_comment');
  }
};
