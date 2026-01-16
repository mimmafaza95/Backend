"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("vendor");

    if (!tableInfo.whatsappModuleId) {
      await queryInterface.addColumn("vendor", "whatsappModuleId", {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "whatsapp_module",
          key: "id",
        },
        onDelete: "SET NULL",
        onUpdate: "CASCADE",
      });
    }

    if (!tableInfo.bannerImage) {
      await queryInterface.addColumn("vendor", "bannerImage", {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      });
    }

    if (!tableInfo.shopDescription) {
      await queryInterface.addColumn("vendor", "shopDescription", {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    // We can leave down as is, or handle potential missing columns, but usually down is for rollback which assumes up ran.
    // Ideally we should check here too but for now I focus on 'up'.
    try {
      await queryInterface.removeColumn("vendor", "whatsappModuleId");
    } catch (e) {}
    try {
      await queryInterface.removeColumn("vendor", "bannerImage");
    } catch (e) {}
    try {
      await queryInterface.removeColumn("vendor", "shopDescription");
    } catch (e) {}
  },
};
