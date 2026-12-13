"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const [cols] = await queryInterface.sequelize.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'vendor_billing' AND COLUMN_NAME = 'tplBilling'`,
    );
    if (cols.length === 0) {
      await queryInterface.addColumn("vendor_billing", "tplBilling", {
        type: Sequelize.STRING,
        allowNull: true,
      });
      await queryInterface.addColumn("vendor_billing", "tplDueDate", {
        type: Sequelize.STRING,
        allowNull: true,
      });
      await queryInterface.addColumn("vendor_billing", "tplIsolir", {
        type: Sequelize.STRING,
        allowNull: true,
      });
      await queryInterface.addColumn("vendor_billing", "tplSuccess", {
        type: Sequelize.STRING,
        allowNull: true,
      });
    }
  },
  async down() {
    // tidak diturunkan — kolom dipakai model VendorBilling
  },
};
