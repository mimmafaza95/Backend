'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('whatsapp_module', 'apiUrl', {
      type: Sequelize.STRING,
      allowNull: true
    });
    await queryInterface.addColumn('whatsapp_module', 'apiMethod', {
      type: Sequelize.STRING,
      allowNull: true
    });
    await queryInterface.addColumn('whatsapp_module', 'apiHeaders', {
      type: Sequelize.TEXT,
      allowNull: true
    });
    await queryInterface.addColumn('whatsapp_module', 'apiPayloadTemplate', {
      type: Sequelize.TEXT,
      allowNull: true
    });
    await queryInterface.addColumn('whatsapp_module', 'isWaba', {
      type: Sequelize.BOOLEAN,
      defaultValue: false
    });
    await queryInterface.changeColumn('whatsapp_module', 'deviceType', {
      type: Sequelize.ENUM('waba_official', 'fonnte', 'apico', 'general', 'baileys'),
      allowNull: true
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('whatsapp_module', 'apiUrl');
    await queryInterface.removeColumn('whatsapp_module', 'apiMethod');
    await queryInterface.removeColumn('whatsapp_module', 'apiHeaders');
    await queryInterface.removeColumn('whatsapp_module', 'apiPayloadTemplate');
    await queryInterface.removeColumn('whatsapp_module', 'isWaba');
    await queryInterface.changeColumn('whatsapp_module', 'deviceType', {
      type: Sequelize.ENUM('baileys', 'fonnte', 'waba_official', 'apico'),
      allowNull: true
    });
  }
};
