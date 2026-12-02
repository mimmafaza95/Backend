"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const tables = await queryInterface.showAllTables();
    const names = tables.map((t) => (typeof t === "string" ? t : t.tableName));
    if (names.includes("affiliate_shop_products")) {
      await queryInterface.dropTable("affiliate_shop_products");
    }
  },

  async down() {
    // Fitur affiliate sudah dihapus; tabel tidak dibuat ulang.
  },
};
