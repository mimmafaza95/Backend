'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('member_alert_log', {
      id: {
        type: Sequelize.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },

      memberId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'member',
          key: 'id'
        },
        onDelete: 'CASCADE'
      },

      memberAlertConfigId: {
        type: Sequelize.BIGINT,
        allowNull: false,
        references: {
          model: 'member_alert_config',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },

      memberType: {
        type: Sequelize.ENUM('hotspot', 'ppoe', 'static'),
        allowNull: false
      },

      metric: {
        type: Sequelize.STRING,
        allowNull: false
      },

      metricValue: {
        type: Sequelize.BIGINT,
        allowNull: false
      },

      status: {
        type: Sequelize.ENUM('triggered', 'sent', 'resolved'),
        allowNull: false,
        defaultValue: 'triggered'
      },

      triggeredAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn('NOW')
      },

      sentAt: {
        type: Sequelize.DATE,
        allowNull: true
      },

      resolvedAt: {
        type: Sequelize.DATE,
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

    await queryInterface.addIndex('member_alert_log', ['memberId']);
    await queryInterface.addIndex('member_alert_log', ['memberAlertConfigId']);
    await queryInterface.addIndex('member_alert_log', ['createdAt']);

  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('member_alert_log');

  }
};
