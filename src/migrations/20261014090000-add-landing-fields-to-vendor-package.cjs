"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("vendor_package", "speed", {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn("vendor_package", "description", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("vendor_package", "features", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("vendor_package", "isPopular", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addColumn("vendor_package", "showOnLanding", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("vendor_package", "speed");
    await queryInterface.removeColumn("vendor_package", "description");
    await queryInterface.removeColumn("vendor_package", "features");
    await queryInterface.removeColumn("vendor_package", "isPopular");
    await queryInterface.removeColumn("vendor_package", "showOnLanding");
  },
};
