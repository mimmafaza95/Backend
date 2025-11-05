'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('device_acs', {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      SSID: {
        type: Sequelize.STRING,
        allowNull: true
      },
      serialNumber: {
        type: Sequelize.TEXT('long'),
        allowNull: false
      },
      macAddress: {
        type: Sequelize.STRING,
        allowNull: true
      },
      deviceId: {
        type: Sequelize.TEXT('long'),
        allowNull: true
      },
      vendorId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'vendor',
          key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      memberId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'member',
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
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('device_acs');
  }
};
