'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('bussiness_history_payment', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      title : {
        type : Sequelize.STRING
      },
      invoiceId : {
        type : Sequelize.STRING
      },
      amount: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      paymentId: {
        type: Sequelize.STRING,
        allowNull: true
      },
      paymentType: {
        type: Sequelize.STRING,
        allowNull: true
      },
      paymentUrl: {
        type: Sequelize.STRING,
        allowNull: true
      },
      payload: {
        type: Sequelize.TEXT('long'),
        allowNull: true
      },
      paymentMethod: {
        type: Sequelize.STRING,
        allowNull: true
      },
      vendorSubcriptionId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'vendor_subcription'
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
      status: {
        type: Sequelize.STRING,
        defaultValue: 'PENDING'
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
    await queryInterface.dropTable('bussiness_history_payment');
  }
};
