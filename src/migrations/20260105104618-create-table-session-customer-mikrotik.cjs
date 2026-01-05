'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('member_sessions', {
      id: {
        type: Sequelize.BIGINT,
        primaryKey: true,
        autoIncrement: true,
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

      sessionId: {
        type: Sequelize.STRING,
        allowNull: true,
      },

      sessionKey: {
        type: Sequelize.STRING,
        allowNull: true,
      },

      username: {
        type: Sequelize.STRING,
        allowNull: false,
      },

      ipAddress: {
        type: Sequelize.STRING,
        allowNull: false,
      },

      macAddress: {
        type: Sequelize.STRING,
        allowNull: true,
      },

      uptime: {
        type: Sequelize.STRING,
        allowNull: true,
      },

      rxBytes: {
        type: Sequelize.BIGINT,
        allowNull: true,
        defaultValue: 0,
      },

      txBytes: {
        type: Sequelize.BIGINT,
        allowNull: true,
        defaultValue: 0,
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

    await queryInterface.addIndex(
      'member_sessions',
      ['memberId', 'sessionKey'],
      {
        unique: true,
        name: 'uniq_member_session_key'
      }
    )
    await queryInterface.addIndex('member_sessions', ['createdAt']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('member_sessions');
  }
};
