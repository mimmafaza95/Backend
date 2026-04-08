'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('company_information', 'registerFormConfig', {
      type: Sequelize.TEXT('long'),
      allowNull: true,
      comment: "Konfigurasi form pendaftaran publik",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('company_information', 'registerFormConfig');
  }
};
