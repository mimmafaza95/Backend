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
        allowNull: false,
        references: {
          model: 'company_information',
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
        type: Sequelize.ENUM(
          'rx', 'tx', 'total',
          'session', 'uptime', 'downtime', 'status',
          'latency', 'packet_loss', 'jitter',
          'signal', 'snr', 'ccq'
        ),
        allowNull: false
      },

      operator: {
        type: Sequelize.ENUM('>', '>=', '<', '<=', '='),
        allowNull: false
      },

      thresholdValue: {
        type: Sequelize.BIGINT,
        allowNull: false,
        comment: 'Selalu dalam satuan bytes / ms / count (tanpa unit)'
      },

      thresholdType: {
        type: Sequelize.ENUM('absolute', 'percentage', 'duration'),
        allowNull: false,
        defaultValue: 'absolute'
      },

      durationSec: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: 'Berapa detik kondisi harus terpenuhi sebelum trigger'
      },

      cooldownSec: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 3600,
        comment: 'Anti spam alert dalam detik'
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

      severity: {
        type: Sequelize.ENUM('low', 'info', 'warning', 'critical'),
        allowNull: false,
        defaultValue: 'info'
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

    // ================= INDEX =================
    await queryInterface.addIndex('member_alert_config', ['companyInformationId']);
    await queryInterface.addIndex('member_alert_config', ['scope']);
    await queryInterface.addIndex('member_alert_config', ['metric']);
    await queryInterface.addIndex('member_alert_config', ['isActive']);
    await queryInterface.addIndex('member_alert_config', ['createdAt']);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('member_alert_config');

    // drop enum (important for postgres, aman juga untuk mysql)
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_member_alert_config_scope";'
    );
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_member_alert_config_memberType";'
    );
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_member_alert_config_metric";'
    );
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_member_alert_config_operator";'
    );
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_member_alert_config_thresholdType";'
    );
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_member_alert_config_severity";'
    );
  }
};
