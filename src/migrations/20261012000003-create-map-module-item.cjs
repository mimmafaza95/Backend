"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("map_module_items", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      mapModuleId: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      name: {
        type: Sequelize.STRING(150),
        allowNull: false,
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      imagePath: {
        type: Sequelize.STRING(500),
        allowNull: true,
      },
      relatedType: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      relatedId: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });

    await queryInterface.addIndex("map_module_items", ["userId"], {
      name: "map_module_items_user_id",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("map_module_items");
  },
};
