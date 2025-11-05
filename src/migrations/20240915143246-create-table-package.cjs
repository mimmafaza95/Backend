'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('package', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      name: {
        type: Sequelize.STRING
      },
      slug: {
        type: Sequelize.STRING
      },
      price: {
        type: Sequelize.INTEGER
      },
      termine: {
        type: Sequelize.STRING
      },
      maxCustomer: {
        type: Sequelize.INTEGER
      },
      maxRouter: {
        type: Sequelize.INTEGER
      },
      maxSmtp: {
        type: Sequelize.INTEGER
      },
      maxDevice: {
        type: Sequelize.INTEGER
      },
      accessRadius: {
        type: Sequelize.BOOLEAN
      },
      accessPushNotification: {
        type: Sequelize.BOOLEAN
      },
      autoSuspend: {
        type: Sequelize.BOOLEAN
      },
      paymentCustom: {
        type: Sequelize.BOOLEAN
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
    await queryInterface.dropTable('package');
  }
};
