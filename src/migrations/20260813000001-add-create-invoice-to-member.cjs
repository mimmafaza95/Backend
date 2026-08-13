'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('member', 'createInvoice', {
      type: Sequelize.BOOLEAN,
      defaultValue: true,
      allowNull: true,
      comment: "Otomatis buat invoice bulanan untuk member ini",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('member', 'createInvoice');
  },
};
