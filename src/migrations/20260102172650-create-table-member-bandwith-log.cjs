'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('member_bandwidth_log', {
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
        onDelete: 'CASCADE'
      },

      rxBytes: {
        type: Sequelize.BIGINT,
        allowNull: false
      },

      txBytes: {
        type: Sequelize.BIGINT,
        allowNull: false
      },

      totalBytes: {
        type: Sequelize.BIGINT,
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

    await queryInterface.addIndex('member_bandwidth_log', ['memberId']);
    await queryInterface.addIndex('member_bandwidth_log', ['vendorMikrotikId']);
    await queryInterface.addIndex('member_bandwidth_log', ['createdAt']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('member_bandwidth_log');
  }
};
