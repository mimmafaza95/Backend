'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('task_management', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        allowNull: false,
        primaryKey: true,
      },
      title: {
        type: Sequelize.STRING
      },
      description : {
        type: Sequelize.TEXT('long')
      },
      asignUserId : {
        type: Sequelize.STRING,
        allowNull: true
      },
      priority: {
        type: Sequelize.ENUM('Rendah', 'Sedang', 'Tinggi'),
        defaultValue: 'Sedang',
        allowNull: false
      },
      dueDate : {
        type: Sequelize.DATEONLY,
        allowNull: true
      },
      startDate: {
        type: Sequelize.DATEONLY,
        allowNull: true
      },
      endDate: {
        type: Sequelize.DATEONLY, 
        allowNull: true
      },
      progress: {
        type: Sequelize.INTEGER,
        defaultValue: 0,
        validate: {
          min: 0,
          max: 100
        }
      },
      statusTaskId : {
        type: Sequelize.INTEGER,
        references: {
          key : 'id',
          model : 'status_task'
        },
        onDelete : 'SET NULL',
        onUpdate : 'CASCADE'
      },
      taskGroupId: {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'task_group'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      taskManagementId: {
        type: Sequelize.UUID,
        references: {
          key: 'id',
          model: 'task_management'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
        allowNull: true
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
    await queryInterface.dropTable('task_management');
  }
};
