"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.removeColumn("company_information", "suspend");
    await queryInterface.removeColumn("company_information", "isolir");
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.addColumn("company_information", "suspend", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addColumn("company_information", "isolir", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
  },
};
