'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('snmp_devices', {
      id: {
        type: Sequelize.BIGINT,
        autoIncrement: true,
        primaryKey: true
      },

      name: {
        type: Sequelize.STRING(100),
        allowNull: false
      },

      deviceType: {
        type: Sequelize.ENUM(
          'core_router',
          'distribution_router',
          'olt',
          'switch',
          'customer_router'
        ),
        allowNull: false
      },

      vendor: {
        type: Sequelize.ENUM('mikrotik', 'zte', 'huawei', 'fiberhome', 'other'),
        allowNull: true
      },

      ipAddress: {
        type: Sequelize.STRING(45),
        allowNull: false
      },

      snmpVersion: {
        type: Sequelize.ENUM('v1', 'v2c', 'v3'),
        defaultValue: 'v2c'
      },

      snmpPort: {
        type: Sequelize.INTEGER,
        defaultValue: 161
      },

      community: {
        type: Sequelize.STRING(100),
        allowNull: true
      },

      v3Username: {
        type: Sequelize.STRING(100),
        allowNull: true
      },

      v3AuthProtocol: {
        type: Sequelize.ENUM('MD5', 'SHA'),
        allowNull: true
      },

      v3AuthPassword: {
        type: Sequelize.STRING(255),
        allowNull: true
      },

      v3PrivProtocol: {
        type: Sequelize.ENUM('DES', 'AES'),
        allowNull: true
      },

      v3PrivPassword: {
        type: Sequelize.STRING(255),
        allowNull: true
      },

      pollingInterval: {
        type: Sequelize.INTEGER,
        defaultValue: 60
      },

      timeout: {
        type: Sequelize.INTEGER,
        defaultValue: 3000
      },

      retry: {
        type: Sequelize.INTEGER,
        defaultValue: 1
      },

      vendorRegionId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'vendor_region',
          key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },

      location: {
        type: Sequelize.STRING(150),
        allowNull: true
      },

      isActive: {
        type: Sequelize.BOOLEAN,
        defaultValue: true
      },

      lastSeenAt: {
        type: Sequelize.DATE,
        allowNull: true
      },

      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'company_information',
          key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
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

    await queryInterface.addIndex('snmp_devices', ['companyInformationId']);
    await queryInterface.addIndex('snmp_devices', ['vendorRegionId']);
    await queryInterface.addIndex('snmp_devices', ['isActive']);
    await queryInterface.addIndex('snmp_devices', ['ipAddress']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('snmp_devices');
  }
};
