'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('message_template', 'platformType', {
      type: Sequelize.ENUM('waba_official', 'apico', 'meta'),
      defaultValue: 'waba_official',
      allowNull: false,
      comment: "Platform target: waba_official (default), apico (auto-register ke Apico), meta (validasi Meta)",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn('message_template', 'platformType', {
      type: Sequelize.ENUM('waba_official', 'apico', 'meta'),
      defaultValue: 'waba_official',
      allowNull: false,
      comment: "Platform target: waba_official (default), apico (auto-register ke Apico), meta (validasi Meta)",
    });
  },
};
