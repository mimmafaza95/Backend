"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("map_module_items", "latitude", {
      type: Sequelize.STRING(50),
      allowNull: true,
    });
    await queryInterface.addColumn("map_module_items", "longitude", {
      type: Sequelize.STRING(50),
      allowNull: true,
    });
  },
  async down(queryInterface) {
    await queryInterface.removeColumn("map_module_items", "latitude");
    await queryInterface.removeColumn("map_module_items", "longitude");
  },
};
