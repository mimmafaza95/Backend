"use strict";

/** @type {import('sequelize-cli').Migration} */

// Perbaikan drift model ↔ DB: kolom yang didefinisikan di model tetapi
// tidak pernah dimigrasikan (muncul sebagai Unknown column saat runtime).
// Semua pakai guard describeTable agar aman dijalankan berulang.
const FIXES = [
  { table: "history_payment_detail", column: "showInvoice", def: (S) => ({ type: S.BOOLEAN, allowNull: true }) },
  { table: "user_subscribtion", column: "fcmAuth", def: (S) => ({ type: S.STRING, allowNull: true }) },
  { table: "olt_scripts", column: "connectionType", def: (S) => ({ type: S.ENUM("ssh", "telnet"), defaultValue: "ssh", allowNull: true }) },
  { table: "olt_widgets", column: "lastOutput", def: (S) => ({ type: S.TEXT("long"), allowNull: true }) },
  { table: "snmp_devices", column: "onuCommand", def: (S) => ({ type: S.TEXT, allowNull: true }) },
  { table: "snmp_devices", column: "onuHeaders", def: (S) => ({ type: S.TEXT, allowNull: true }) },
  { table: "snmp_devices", column: "isVirtual", def: (S) => ({ type: S.BOOLEAN, defaultValue: false, allowNull: true }) },
  { table: "snmp_onus", column: "rawData", def: (S) => ({ type: S.TEXT("long"), allowNull: true }) },
];

module.exports = {
  async up(queryInterface, Sequelize) {
    const cache = {};
    for (const fix of FIXES) {
      if (!cache[fix.table]) {
        try {
          cache[fix.table] = await queryInterface.describeTable(fix.table);
        } catch (e) {
          cache[fix.table] = null; // tabel tidak ada → lewati
        }
      }
      const info = cache[fix.table];
      if (info && !info[fix.column]) {
        await queryInterface.addColumn(fix.table, fix.column, fix.def(Sequelize));
      }
    }
  },

  async down(queryInterface) {
    const cache = {};
    for (const fix of FIXES) {
      if (!cache[fix.table]) {
        try {
          cache[fix.table] = await queryInterface.describeTable(fix.table);
        } catch (e) {
          cache[fix.table] = null;
        }
      }
      const info = cache[fix.table];
      if (info && info[fix.column]) {
        try {
          await queryInterface.removeColumn(fix.table, fix.column);
        } catch (e) {
          // ignore
        }
      }
    }
  },
};
