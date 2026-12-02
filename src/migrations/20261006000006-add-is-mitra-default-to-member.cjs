"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("member", "isMitraDefault", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: "Baris member default milik akun mitra (bukan pelanggan)",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("member", "isMitraDefault");
  },
};
