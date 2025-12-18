'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
   
    await queryInterface.addColumn('journal_voucher', 'journalVersion', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue : false
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('journal_voucher', 'journalVersion');
  }
};
