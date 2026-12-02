"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("company_information", "slogan", {
      type: Sequelize.STRING,
      allowNull: true,
      comment: "Slogan/tagline perusahaan",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("company_information", "slogan");
  },
};
