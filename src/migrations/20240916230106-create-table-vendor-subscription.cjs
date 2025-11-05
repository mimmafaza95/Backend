'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('vendor_subcription', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      startDate: {
        type: Sequelize.DATE
      },
      endDate: {
        type: Sequelize.DATE
      },
      status: {
        type: Sequelize.STRING,
        defaultValue: 'disable'
      },
      paymentStatus: {
        type: Sequelize.STRING,
        defaultValue: 'PENDING'
      },
      maxCustomer: {
        type: Sequelize.INTEGER,
        defaultValue: 50
      },
      maxRouter: {
        type: Sequelize.INTEGER,
        defaultValue: 1
      },
      maxSmtp: {
        type: Sequelize.INTEGER,
        defaultValue: 1
      },
      maxDevice: {
        type: Sequelize.INTEGER,
        defaultValue: 0
      },
      accessRadius: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      accessPushNotification: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      autoSuspend: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      isPaymentCustom: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      listApiAcceptPayment: {
        type: Sequelize.STRING,
        defaultValue: 'default'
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
      packageId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'package'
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
      }
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('vendor_subcription');
  }
};
