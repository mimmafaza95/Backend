'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('member', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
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
      vendorId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'vendor'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      vendorPackageId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'vendor_package'
        },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      customerCode: {
        type: Sequelize.STRING
      },
      hotspotId: {
        type: Sequelize.STRING
      },
      username: {
        type: Sequelize.STRING
      },
      password: {
        type: Sequelize.STRING
      },
      profile: {
        type: Sequelize.STRING
      },
      price: {
        type: Sequelize.INTEGER,
        defaultValue: 0
      },
      whatsappNo: {
        type: Sequelize.STRING
      },
      isolir: {
        type: Sequelize.BOOLEAN
      },
      memberType: {
        type: Sequelize.STRING,
        allowNull: true
      },
      status: {
        type: Sequelize.INTEGER,
        defaultValue: 1
      },
      useRadius: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      address: {
        type: Sequelize.TEXT('long'),
        allowNull: true,
      },
      billingDate: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      billingTime: {
        type: Sequelize.STRING,
        allowNull: true,
        defaultValue: '12:30'
      },
      vendorOdpId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'vendor_odp'
        },
        onDelete: "SET NULL",
        onUpdate: "CASCADE"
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
    await queryInterface.dropTable('member');
  }
};