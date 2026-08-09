"use strict";

const { QueryInterface, DataTypes } = require("sequelize");

module.exports = {
  up: async (queryInterface) => {
    await queryInterface.addColumn("vendor_billing", "uniqueCodeMode", {
      type: DataTypes.ENUM("random", "fixed"),
      allowNull: false,
      defaultValue: "random",
    });

    await queryInterface.addColumn("vendor_billing", "fixedUniqueCode", {
      type: DataTypes.INTEGER,
      allowNull: true,
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn("vendor_billing", "uniqueCodeMode");
    await queryInterface.removeColumn("vendor_billing", "fixedUniqueCode");
  },
};
