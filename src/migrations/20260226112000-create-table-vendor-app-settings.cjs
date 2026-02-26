"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("vendor_app_settings", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "company_information",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      appName: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      appLogo: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      },
      pwaShortName: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      androidApkUrl: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    await queryInterface.addIndex("vendor_app_settings", ["companyInformationId"]);
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("vendor_app_settings");
  },
};
