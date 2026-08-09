"use strict";

const { QueryInterface, DataTypes } = require("sequelize");

module.exports = {
  up: async (queryInterface) => {
    await queryInterface.addColumn("member", "uniqueCodes", {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "Kode unik override per pelanggan untuk invoice (jika diisi, override pengaturan vendor billing)",
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn("member", "uniqueCodes");
  },
};
