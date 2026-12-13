'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('whatsapp_module', 'deviceType', {
      type: Sequelize.ENUM('waba_official', 'fonnte', 'apico', 'general', 'baileys'),
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn('whatsapp_module', 'deviceType', {
      type: Sequelize.ENUM('waba_official', 'fonnte', 'apico', 'general', 'baileys'),
      allowNull: true,
    });
  },
};
