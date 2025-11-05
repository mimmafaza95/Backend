'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('task_group', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      title: {
        type: Sequelize.STRING
      },
      description : {
        type: Sequelize.TEXT('long')
      },
      vendorId: {
        type: Sequelize.STRING,
        allowNull: false
      },
      transDate : {
        type: Sequelize.DATEONLY,
        allowNull: false
      },
      indexGroup : {
        type: Sequelize.INTEGER,
        allowNull: false
      },
      vendorId : {
        type: Sequelize.INTEGER,
        references : {
          key : 'id',
          model : 'vendor'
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
    await queryInterface.dropTable('task_group');
  }
};
