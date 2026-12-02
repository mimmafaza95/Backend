"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("withdrawal_request", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      userId: { type: Sequelize.INTEGER, allowNull: false },
      vendorId: { type: Sequelize.INTEGER, allowNull: true },
      amount: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
      adminFee: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
      bankName: { type: Sequelize.STRING },
      accountNumber: { type: Sequelize.STRING },
      accountName: { type: Sequelize.STRING },
      status: {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: "PENDING",
      },
      note: { type: Sequelize.TEXT },
      reviewedBy: { type: Sequelize.INTEGER, allowNull: true },
      reviewedAt: { type: Sequelize.DATE, allowNull: true },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("withdrawal_request");
  },
};
