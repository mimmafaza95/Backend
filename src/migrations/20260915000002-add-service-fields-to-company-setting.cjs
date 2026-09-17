"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("company_setting", "mikrotikId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("company_setting", "memberType", {
      type: Sequelize.STRING,
      defaultValue: "ppoe",
    });
    await queryInterface.addColumn("company_setting", "vendorPackageId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("company_setting", "price", {
      type: Sequelize.INTEGER,
      defaultValue: 0,
    });
    await queryInterface.addColumn("company_setting", "username", {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn("company_setting", "accountPassword", {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn("company_setting", "profile", {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn("company_setting", "vendorRegionId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("company_setting", "vendorOdpId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("company_setting", "odpPort", {
      type: Sequelize.STRING,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("company_setting", "mikrotikId");
    await queryInterface.removeColumn("company_setting", "memberType");
    await queryInterface.removeColumn("company_setting", "vendorPackageId");
    await queryInterface.removeColumn("company_setting", "price");
    await queryInterface.removeColumn("company_setting", "username");
    await queryInterface.removeColumn("company_setting", "accountPassword");
    await queryInterface.removeColumn("company_setting", "profile");
    await queryInterface.removeColumn("company_setting", "vendorRegionId");
    await queryInterface.removeColumn("company_setting", "vendorOdpId");
    await queryInterface.removeColumn("company_setting", "odpPort");
  },
};
