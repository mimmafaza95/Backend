"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("vendor", "balance_pending", {
      type: Sequelize.DOUBLE,
      defaultValue: 0,
      after: "balance",
    });

    await queryInterface.addColumn("history_payment", "isSettled", {
      type: Sequelize.BOOLEAN,
      defaultValue: true, // Default true agar transaksi lama dianggap sudah settled
      after: "status",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("vendor", "balance_pending");
    await queryInterface.removeColumn("history_payment", "isSettled");
  },
};
