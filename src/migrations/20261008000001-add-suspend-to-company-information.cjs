"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("company_information", "suspend", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: "Akun mitra disuspend sehingga tidak bisa login",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("company_information", "suspend");
  },
};
