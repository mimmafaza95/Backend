'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('whatsapp_history', {
      id: {
        allowNull: false,
        primaryKey: true,
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4
      },
      whatsapp_module_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'whatsapp_module',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      from: {
        type: Sequelize.STRING,
        allowNull: false
      },
      to: {
        type: Sequelize.STRING,
        allowNull: false
      },
      message: {
        type: Sequelize.TEXT,
        allowNull: false
      },
      messageId: {
        type: Sequelize.STRING,
        allowNull: true
      },
      type: {
        type: Sequelize.ENUM('text', 'image', 'document', 'video', 'template'),
        defaultValue: 'text'
      },
      status: {
        type: Sequelize.ENUM('sent', 'delivered', 'read', 'failed'),
        defaultValue: 'sent'
      },
      isIncoming: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      rawResponse: {
        type: Sequelize.TEXT,
        allowNull: true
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

    // Add indexes for faster chat loading
    await queryInterface.addIndex('whatsapp_history', ['whatsapp_module_id']);
    await queryInterface.addIndex('whatsapp_history', ['from']);
    await queryInterface.addIndex('whatsapp_history', ['to']);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('whatsapp_history');
  }
};
