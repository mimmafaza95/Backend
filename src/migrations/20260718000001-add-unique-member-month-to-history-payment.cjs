"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Bersihkan duplikat: hapus id yg lebih besar, pertahankan yg terkecil
    // Gunakan self-join (MySQL compatible)
    await queryInterface.sequelize.query(`
      DELETE hp1
      FROM history_payment hp1
      INNER JOIN history_payment hp2
        ON hp1.memberId = hp2.memberId
        AND hp1.monthYear = hp2.monthYear
        AND hp1.id > hp2.id
      WHERE hp1.memberId IS NOT NULL
        AND hp1.monthYear IS NOT NULL
    `);

    // Note: MySQL tidak support partial/conditional unique index.
    // Tapi MySQL menganggap NULL sebagai unique — (NULL, "2026-07") != (NULL, "2026-07").
    // Jadi unique index biasa sudah cukup.
    await queryInterface.addIndex("history_payment", ["memberId", "monthYear"], {
      name: "history_payment_member_month_unique",
      unique: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_member_month_unique",
    );
  },
};
