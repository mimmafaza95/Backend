"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("user_permissions", "salaryType", {
      type: Sequelize.ENUM("fixed", "commission"),
      allowNull: true,
      defaultValue: "commission",
      comment: "Tipe gaji kolektor: tetap atau komisi per pelanggan",
    });

    await queryInterface.addColumn("user_permissions", "feeAmount", {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: 0,
      comment: "Nominal gaji atau komisi",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("user_permissions", "salaryType");
    await queryInterface.removeColumn("user_permissions", "feeAmount");
  },
};
