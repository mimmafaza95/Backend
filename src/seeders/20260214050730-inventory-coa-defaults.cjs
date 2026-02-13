"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.bulkInsert("chart_of_account", [
      {
        accountNo: "1-1040",
        accountName: "Persediaan Barang (Inventory)",
        accountType: "Aset",
        description:
          "Akun untuk mencatat nilai aset fisik barang di gudang (Modem, Kabel, dll)",
        userId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        accountNo: "5-1000",
        accountName: "Harga Pokok Penjualan (HPP) Perangkat",
        accountType: "Beban",
        description:
          "Beban yang diakui saat barang keluar/terpasang ke pelanggan",
        userId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        accountNo: "5-1010",
        accountName: "Beban Kerusakan & Penyesuaian Stok",
        accountType: "Beban",
        description:
          "Akun untuk mencatat kerugian akibat barang rusak, hilang, atau selisih opname",
        userId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        accountNo: "4-1010",
        accountName: "Pendapatan Penjualan Perangkat",
        accountType: "Pendapatan",
        description:
          "Pendapatan dari hasil penjualan perangkat/hardware ke member",
        userId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete("chart_of_account", {
      accountNo: {
        [Sequelize.Op.in]: ["1-1040", "5-1000", "5-1010", "4-1010"],
      },
    });
  },
};
