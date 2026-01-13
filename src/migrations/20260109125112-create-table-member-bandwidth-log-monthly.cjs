'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('member_bandwidth_log_monthly', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        allowNull: false,
        primaryKey: true,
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

      memberType: {
        type: Sequelize.ENUM('hotspot', 'ppoe', 'static'),
        allowNull: false
      },

      vendorMikrotikId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'vendor_mikrotik',
          key: 'id'
        },
        onDelete: 'SET NULL'
      },

      routerIdentity: {
        type: Sequelize.STRING,
        allowNull: true
      },

      source: {
        type: Sequelize.ENUM('queue', 'hotspot', 'ppp'),
        allowNull: false
      },

      username: {
        type: Sequelize.STRING,
        allowNull: true,
        comment: 'hotspot/ppp username'
      },

      ipAddress: {
        type: Sequelize.STRING,
        allowNull: true
      },

      macAddress: {
        type: Sequelize.STRING,
        allowNull: true
      },

      sessionCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: 'khusus hotspot, jumlah device',
        defaultValue: 0
      },

      uptimeSec: {
        type: Sequelize.BIGINT,
        allowNull: true,
        comment: 'lama online dalam detik',
        defaultValue: 0
      },

      rxBytes: {
        type: Sequelize.BIGINT,
        allowNull: false,
        defaultValue: 0
      },

      txBytes: {
        type: Sequelize.BIGINT,
        allowNull: false,
        defaultValue: 0
      },

      totalBytes: {
        type: Sequelize.BIGINT,
        allowNull: false,
        defaultValue: 0
      },

      lastRxBytes: {
        type: Sequelize.BIGINT,
        allowNull: true,
        defaultValue: 0
      },

      lastTxBytes: {
        type: Sequelize.BIGINT,
        allowNull: true,
        defaultValue: 0
      },

      lastTotalBytes: {
        type: Sequelize.BIGINT,
        allowNull: true,
        defaultValue: 0
      },

      rateRx: {
        type: Sequelize.BIGINT,
        allowNull: true,
        comment: 'bps'
      },

      rateTx: {
        type: Sequelize.BIGINT,
        allowNull: true,
        comment: 'bps'
      },

      isOnline: {
        type: Sequelize.BOOLEAN,
        allowNull: true
      },

      rawData: {
        type: Sequelize.JSON,
        allowNull: true,
        comment: 'raw payload dari mikrotik (debug & audit)'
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

    await queryInterface.addIndex('member_bandwidth_log_monthly', ['memberId']);
    await queryInterface.addIndex('member_bandwidth_log_monthly', ['memberType']);
    await queryInterface.addIndex('member_bandwidth_log_monthly', ['vendorMikrotikId']);
    await queryInterface.addIndex('member_bandwidth_log_monthly', ['createdAt']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('member_bandwidth_log_monthly');
  }
};
