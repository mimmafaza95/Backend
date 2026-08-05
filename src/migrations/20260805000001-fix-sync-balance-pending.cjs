"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Fix: Sync balance_pending dengan data aktual
    // balance_pending seharusnya = SUM(totalAmount) dari record dengan isSettled = false
    // Jika tidak ada record unsettled, balance_pending harus = 0

    await queryInterface.sequelize.query(`
      UPDATE vendor v
      INNER JOIN (
        SELECT
          vendorId,
          COALESCE(SUM(totalAmount), 0) AS correct_pending
        FROM history_payment
        WHERE isSettled = 0
          AND paymentType = 'payment_subscription'
        GROUP BY vendorId
      ) hp ON hp.vendorId = v.id
      SET v.balance_pending = hp.correct_pending
      WHERE v.balance_pending != hp.correct_pending
    `);

    // Untuk vendor yang TIDAK ADA record unsettled, set balance_pending = 0
    await queryInterface.sequelize.query(`
      UPDATE vendor v
      SET v.balance_pending = 0
      WHERE v.balance_pending > 0
        AND NOT EXISTS (
          SELECT 1 FROM history_payment hp
          WHERE hp.vendorId = v.id
            AND hp.isSettled = 0
            AND hp.paymentType = 'payment_subscription'
        )
    `);
  },

  async down(queryInterface, Sequelize) {
    // Rollback: tidak bisa dikembalikan karena data asli tidak tersimpan
    // Biarkan kosong - data sebelumnya tidak diketahui
  },
};
