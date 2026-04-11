'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('email_inboxes', 'bankName', {
      type: Sequelize.STRING,
      allowNull: true,
      after: 'fromEmail'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('email_inboxes', 'bankName');
  }
};
