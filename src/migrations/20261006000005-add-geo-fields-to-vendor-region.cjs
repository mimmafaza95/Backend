"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("vendor_region", "latitude", { type: Sequelize.DECIMAL(10, 7), allowNull: true });
    await queryInterface.addColumn("vendor_region", "longitude", { type: Sequelize.DECIMAL(10, 7), allowNull: true });
    await queryInterface.addColumn("vendor_region", "regionType", { type: Sequelize.STRING, allowNull: true });
    await queryInterface.addColumn("vendor_region", "regionCode", { type: Sequelize.STRING, allowNull: true });
    await queryInterface.addColumn("vendor_region", "regionParent", { type: Sequelize.STRING, allowNull: true });
    await queryInterface.addColumn("vendor_region", "geoJson", { type: Sequelize.TEXT("long"), allowNull: true });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("vendor_region", "latitude");
    await queryInterface.removeColumn("vendor_region", "longitude");
    await queryInterface.removeColumn("vendor_region", "regionType");
    await queryInterface.removeColumn("vendor_region", "regionCode");
    await queryInterface.removeColumn("vendor_region", "regionParent");
    await queryInterface.removeColumn("vendor_region", "geoJson");
  },
};
