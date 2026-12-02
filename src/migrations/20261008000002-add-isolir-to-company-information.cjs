"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("company_information", "isolir", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: "Akun mitra diisolir",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("company_information", "isolir");
  },
};
