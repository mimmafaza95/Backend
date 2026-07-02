'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('message_template', 'platformType', {
      type: Sequelize.ENUM('wiku', 'apico', 'meta'),
      defaultValue: 'wiku',
      allowNull: false,
      comment: "Platform target: wiku (default), apico (auto-register ke Apico), meta (validasi Meta)",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('message_template', 'platformType');
  }
};
