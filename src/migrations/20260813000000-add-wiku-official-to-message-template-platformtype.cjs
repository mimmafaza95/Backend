'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('message_template', 'platformType', {
      type: Sequelize.ENUM('wiku', 'apico', 'meta', 'wiku_official'),
      defaultValue: 'wiku',
      allowNull: false,
      comment: "Platform target: wiku (default), apico (auto-register ke Apico), meta (validasi Meta), wiku_official (WhatsApp Resmi)",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn('message_template', 'platformType', {
      type: Sequelize.ENUM('wiku', 'apico', 'meta'),
      defaultValue: 'wiku',
      allowNull: false,
      comment: "Platform target: wiku (default), apico (auto-register ke Apico), meta (validasi Meta)",
    });
  },
};
