'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('whatsapp_module', 'phoneNumberId', {
      type: Sequelize.STRING,
      allowNull: true
    });
    await queryInterface.addColumn('whatsapp_module', 'wabaId', {
      type: Sequelize.STRING,
      allowNull: true
    });
    // Update ENUM for deviceType
    await queryInterface.changeColumn('whatsapp_module', 'deviceType', {
      type: Sequelize.ENUM('baileys', 'fonnte', 'waba_official'),
      allowNull: true
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('whatsapp_module', 'phoneNumberId');
    await queryInterface.removeColumn('whatsapp_module', 'wabaId');
    // Revert ENUM for deviceType
    await queryInterface.changeColumn('whatsapp_module', 'deviceType', {
      type: Sequelize.ENUM('baileys', 'fonnte'),
      allowNull: true
    });
  }
};
