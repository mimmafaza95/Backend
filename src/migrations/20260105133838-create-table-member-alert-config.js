'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('member_alert_config', {
      id: {
        type: Sequelize.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },

      name: {
        type: Sequelize.STRING,
        allowNull: false
      },

      scope: {
        type: Sequelize.ENUM('global', 'member', 'profile'),
        allowNull: false,
        defaultValue: 'global'
      },

      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'company_information',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },

      memberId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'member',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },

      memberType: {
        type: Sequelize.ENUM('hotspot', 'ppoe', 'static', 'all'),
        allowNull: false,
        defaultValue: 'all'
      },

      metric: {
        type: Sequelize.ENUM('rx', 'tx', 'total', 'session'),
        allowNull: false
      },

      operator: {
        type: Sequelize.ENUM('>', '>=', '<', '<=', '='),
        allowNull: false
      },

      thresholdValue: {
        type: Sequelize.BIGINT,
        allowNull: false,
        comment: 'bytes atau jumlah session'
      },

      thresholdType: {
        type: Sequelize.STRING,
        allowNull: false,
      },

      durationSec: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: 'berapa detik kondisi harus terpenuhi (optional)'
      },

      cooldownSec: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 3600,
        comment: 'anti spam alert (detik)'
      },

      isActive: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },

      sendWhatsapp: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },

      sendEmail: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false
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

    await queryInterface.addIndex('member_alert_config', ['companyInformationId']);
    await queryInterface.addIndex('member_alert_config', ['memberId']);
    await queryInterface.addIndex('member_alert_config', ['createdAt']);

  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('member_alert_config');

  }
};
