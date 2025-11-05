'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('task_replay', {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      name : {
        type : Sequelize.STRING,
        allowNull: false
      },
      message : {
        type : Sequelize.TEXT('long'),
        allowNull: true
      },
      replayType : {
        type : Sequelize.STRING,
        allowNull: true
      },
      userLike : {
        type : Sequelize.TEXT('long'),
        allowNull: true
      },
      userId: {
        type: Sequelize.INTEGER,
        references: {
          key : 'id',
          model : 'users',
        },
        onDelete : 'CASCADE',
        onUpdate : 'CASCADE'
      },
      attachments : {
        type : Sequelize.TEXT('long'),
        allowNull: true
      },
      taskManagementId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: {
          key : 'id',
          model : 'task_management',
        },
        onDelete : 'CASCADE',
        onUpdate : 'CASCADE'
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('task_replay');
  }
};
