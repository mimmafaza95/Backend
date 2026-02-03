"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("history_payment", "discountMasterId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    // Add index for faster lookups
    await queryInterface.addIndex("history_payment", ["discountMasterId"], {
      name: "idx_history_payment_discount_master_id",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeIndex(
      "history_payment",
      "idx_history_payment_discount_master_id",
    );
    await queryInterface.removeColumn("history_payment", "discountMasterId");
  },
};
