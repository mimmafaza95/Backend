'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('log_activity', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      title: {
        type: Sequelize.STRING
      },
      logType: {
        type: Sequelize.STRING
      },
      method: {
        type: Sequelize.STRING
      },
      payload: {
        type: Sequelize.TEXT('long')
      },
      action: {
        type: Sequelize.STRING
      },
      icon: {
        type: Sequelize.STRING
      },
      severity: {
        type: Sequelize.STRING
      },
      message: {
        type: Sequelize.TEXT('long')
      },
      vendorId : {
        type : Sequelize.INTEGER,
        references : {
          id : 'id',
          model : 'vendor'
        },
        onDelete: "CASCADE"
      },
      userId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'users'
        },
        onDelete: 'CASCADE'
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('log_activity');
  }
};
