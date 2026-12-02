"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("landing_gallery", "isLanding", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    });
    // Gambar yang sudah ada dianggap tampil di landing agar tidak mendadak hilang
    await queryInterface.sequelize.query(
      "UPDATE landing_gallery SET isLanding = true",
    );
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("landing_gallery", "isLanding");
  },
};
