'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('member_bandwidth_usage', {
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

    await queryInterface.addIndex('member_bandwidth_usage', ['memberId']);
    await queryInterface.addIndex('member_bandwidth_usage', ['memberType']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('member_bandwidth_usage');
  }
};
