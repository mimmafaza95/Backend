"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("member");

    if (!tableInfo.memberId) {
      await queryInterface.addColumn("member", "memberId", {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: "ID pelanggan lain yang berelasi (khusus Hotspot)",
      });
    }
  },

  async down(queryInterface) {
    try {
      await queryInterface.removeColumn("member", "memberId");
    } catch (e) {
      // ignore if column doesn't exist
    }
  },
};
