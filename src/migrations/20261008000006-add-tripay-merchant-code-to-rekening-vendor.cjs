"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("rekening_vendor", "tripayMerchantCode", {
      type: Sequelize.STRING,
      allowNull: true,
      comment: "Merchant code Tripay milik ISP",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("rekening_vendor", "tripayMerchantCode");
  },
};
