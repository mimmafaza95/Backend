"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    // Add discountMasterId to member table
    await queryInterface.addColumn("member", "discountMasterId", {
      type: Sequelize.BIGINT,
      allowNull: true,
      references: {
        model: "discount_masters",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    // Add discountStartDate to track when discount started for this member
    await queryInterface.addColumn("member", "discountStartDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
      comment: "Tanggal mulai diskon untuk member ini",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("member", "discountMasterId");
    await queryInterface.removeColumn("member", "discountStartDate");
  },
};
