'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('member_alert_config', 'sendWebPush', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      after: 'sendEmail'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('member_alert_config', 'sendWebPush');
  }
};
