"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = [
      "bussiness_history_payment",
      "history_payment",
      "member",
      "notification",
      "package_list",
      "payment_method",
      "rekening_vendor",
      "user_permissions",
      "users",
      "vendor",
      "vendor_mikrotik",
      "vendor_odp",
      "vendor_package",
      "vendor_radius",
      "vendor_smtp",
      "vendor_subcription",
      "vendor_voucher",
      "voucher_generator",
      "whatsapp_module",
    ];

    for (const table of tables) {
      try {
        await queryInterface.sequelize.query(
          `ALTER TABLE \`${table}\` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
        );
      } catch (error) {
        console.error(
          `Error converting table ${table} to utf8mb4:`,
          error.message,
        );
      }
    }
  },

  async down(queryInterface, Sequelize) {
    // Reverting to latin1 might lose data if Unicode characters were stored.
    // However, for consistency:
    const tables = [
      "bussiness_history_payment",
      "history_payment",
      "member",
      "notification",
      "package_list",
      "payment_method",
      "rekening_vendor",
      "user_permissions",
      "users",
      "vendor",
      "vendor_mikrotik",
      "vendor_odp",
      "vendor_package",
      "vendor_radius",
      "vendor_smtp",
      "vendor_subcription",
      "vendor_voucher",
      "voucher_generator",
      "whatsapp_module",
    ];

    for (const table of tables) {
      try {
        await queryInterface.sequelize.query(
          `ALTER TABLE \`${table}\` CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;`,
        );
      } catch (error) {
        console.error(
          `Error reverting table ${table} to latin1:`,
          error.message,
        );
      }
    }
  },
};
