'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('vendor_mikrotik', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      name: {
        type: Sequelize.STRING
      },
      host: {
        type: Sequelize.TEXT
      },
      ip: {
        type: Sequelize.TEXT,
      },
      port: {
        type: Sequelize.TEXT
      },
      username: {
        type: Sequelize.TEXT
      },
      password: {
        type: Sequelize.TEXT
      },
      error_status: {
        type: Sequelize.TEXT('long')
      },
      isActive: {
        type: Sequelize.BOOLEAN
      },
      accessType: {
        type: Sequelize.ENUM(['hotspot', 'pppoe']),
        allowNull: false,
      },
      model : {
        type: Sequelize.STRING,
        allowNull: true
      },
      userId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'users'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    })
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('vendor_mikrotik');
  }
};
