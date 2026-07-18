"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("olt_scripts", {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      name: {
        type: Sequelize.STRING(150),
        allowNull: false,
      },
      command: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      vendor: {
        type: Sequelize.ENUM("zte", "hsgq", "huawei", "fiberhome", "other"),
        defaultValue: "zte",
      },
      description: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "company_information",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
      },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("olt_scripts");
  },
};
