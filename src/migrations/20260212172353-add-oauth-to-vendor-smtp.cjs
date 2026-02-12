"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("vendor_smtp", "authType", {
      type: Sequelize.ENUM("manual", "google"),
      defaultValue: "manual",
    });
    await queryInterface.addColumn("vendor_smtp", "accessToken", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("vendor_smtp", "refreshToken", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("vendor_smtp", "expiryDate", {
      type: Sequelize.BIGINT,
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("vendor_smtp", "authType");
    await queryInterface.removeColumn("vendor_smtp", "accessToken");
    await queryInterface.removeColumn("vendor_smtp", "refreshToken");
    await queryInterface.removeColumn("vendor_smtp", "expiryDate");
  },
};
