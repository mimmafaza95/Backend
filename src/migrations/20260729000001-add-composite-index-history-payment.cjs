"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addIndex(
      "history_payment",
      ["memberId", "monthYear", "status"],
      {
        name: "history_payment_member_month_status_idx",
      },
    );
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_member_month_status_idx",
    );
  },
};
