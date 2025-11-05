'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('history_payment', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      invoiceId : {
        type : Sequelize.STRING
      },
      title: {
        type: Sequelize.STRING
      },
      name: {
        type: Sequelize.STRING
      },
      payToken: {
        type: Sequelize.STRING
      },
      paymentId: {
        type: Sequelize.STRING
      },
      paymentType: {
        type: Sequelize.STRING
      },
      paymentMethod: {
        type: Sequelize.STRING
      },
      amount: {
        type: Sequelize.FLOAT,
        defaultValue : 0
      },
      status: {
        type: Sequelize.STRING
      },
      description: {
        allowNull: true,
        type: Sequelize.STRING
      },
      memberId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'member',
          key: 'id'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      vendorId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'vendor'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      userId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'users'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      referenceId : {
        type: Sequelize.INTEGER,
      },
      paymentUrl: {
        type: Sequelize.STRING,
      },
      monthYear: {
        type: Sequelize.STRING
      },
      payload: {
        type: Sequelize.TEXT('long')
      },
      approveBy: {
        type: Sequelize.STRING
      },
      referencePayment : {
        type : Sequelize.STRING
      },
      adminFee : {
        type : Sequelize.FLOAT
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('history_payment');
  }
};