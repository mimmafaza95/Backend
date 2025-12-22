'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('snmp_metrics', {
      id: {
        type: Sequelize.BIGINT,
        autoIncrement: true,
        primaryKey: true
      },

      deviceId: {
        type: Sequelize.BIGINT,
        allowNull: false,
        references: {
          model: 'snmp_devices',
          key: 'id'
        },
        onDelete: 'CASCADE'
      },

      interfaceId: {
        type: Sequelize.BIGINT,
        allowNull: true,
        references: {
          model: 'snmp_interfaces',
          key: 'id'
        },
        onDelete: 'CASCADE'
      },

      vendor: {
        type: Sequelize.STRING(50),
        allowNull: false
      },

      deviceType: {
        type: Sequelize.STRING(50),
        allowNull: false
      },

      metric: {
        type: Sequelize.STRING(50),
        allowNull: false
      },

      value: {
        type: Sequelize.DECIMAL(18, 4),
        allowNull: false
      },

      unit: {
        type: Sequelize.STRING(20),
        allowNull: true
      },

      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn('NOW')
      },

      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn('NOW')
      },
    });

    await queryInterface.addIndex('snmp_metrics', ['deviceId']);
    await queryInterface.addIndex('snmp_metrics', ['interfaceId']);
    await queryInterface.addIndex('snmp_metrics', ['createdAt']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('snmp_metrics');
  }
};
