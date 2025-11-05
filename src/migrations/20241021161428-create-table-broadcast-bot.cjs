'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('broadcast_bot', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      title: {
        type: Sequelize.STRING,
        allowNull: true
      },
      memberListId: {
        type: Sequelize.TEXT('long'),
        allowNull: true
      },
      targetAll: {
        type: Sequelize.BOOLEAN
      },
      message: {
        type: Sequelize.TEXT('long')
      },
      vendorId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'vendor'
        },
        onDelete : "CASCADE"
      },
      userId : {
        type : Sequelize.INTEGER,
        references : {
          id : 'id',
          model : 'users'
        },
        onDelete : "CASCADE"
      },
      whatsappModuleId : {
        type : Sequelize.INTEGER,
        references : {
          id : 'id',
          model : 'whatsapp_module'
        },
        onDelete : 'CASCADE'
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
    await queryInterface.dropTable('broadcast_bot');
  }
};
