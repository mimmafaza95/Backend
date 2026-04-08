'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('member', 'isRegisteredViaPublic', {
      type: Sequelize.BOOLEAN,
      defaultValue: false,
      comment: "Apakah terdaftar melalui form publik",
    });

    await queryInterface.addColumn('member', 'registeredAt', {
      type: Sequelize.DATE,
      allowNull: true,
      comment: "Tanggal pendaftaran melalui form publik",
    });

    await queryInterface.addColumn('member', 'notes', {
      type: Sequelize.TEXT,
      allowNull: true,
      comment: "Catatan dari pelanggan",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('member', 'isRegisteredViaPublic');
    await queryInterface.removeColumn('member', 'registeredAt');
    await queryInterface.removeColumn('member', 'notes');
  }
};
