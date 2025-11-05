'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('vendor_billing', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      name: {
        type: Sequelize.STRING,
        allowNull: true
      },
      billingDate: {
        type: Sequelize.STRING
      },
      billingTime: {
        type: Sequelize.STRING
      },
      type: {
        type: Sequelize.STRING,
        allowNull: true
      },
      messageWhatsapp: {
        type: Sequelize.TEXT('long'),
        allowNull: true
      },
      messageWhatsappIsolir: {
        type: Sequelize.TEXT('long'),
        allowNull: true
      },
      messageEmail: {
        type: Sequelize.TEXT('long'),
        allowNull: true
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
      isEmail: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      isWhatsapp: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      pushNotification: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      autoSuspend: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      numberOfDaySuspend: {
        type: Sequelize.INTEGER,
        defaultValue: 1
      },
      vendorSmtpId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'vendor_smtp'
        },
        onDelete: 'SET NULL'
      },
      whatsappModuleId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'whatsapp_module'
        },
        onDelete: 'SET NULL'
      },
      isActive: {
        type: Sequelize.BOOLEAN,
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
    await queryInterface.dropTable('vendor_billing');
  }
};
