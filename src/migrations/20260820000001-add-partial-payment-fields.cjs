"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Tambah field remainingAmount di history_payment untuk tracking sisa piutang
    await queryInterface.addColumn("history_payment", "remainingAmount", {
      type: Sequelize.FLOAT,
      defaultValue: 0,
    });

    // Tambah field category di history_payment_detail untuk membedakan type line item
    // 'item' = line item invoice (default), 'discount' = diskon, 'tax' = pajak,
    // 'payment' = pembayaran/cicilan, 'arrears' = piutang dari invoice lama
    await queryInterface.addColumn("history_payment_detail", "category", {
      type: Sequelize.STRING,
      defaultValue: "item",
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("history_payment", "remainingAmount");
    await queryInterface.removeColumn("history_payment_detail", "category");
  },
};
