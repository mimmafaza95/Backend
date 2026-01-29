"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("message_template", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      name: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      type: {
        type: Sequelize.ENUM(
          "PENDING",
          "SUCCESS",
          "CANCEL",
          "FAILED",
          "CUSTOM",
        ),
        allowNull: false,
        defaultValue: "CUSTOM",
      },
      content: {
        type: Sequelize.TEXT("long"),
        allowNull: false,
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      isDefault: {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
      },
      isActive: {
        type: Sequelize.BOOLEAN,
        defaultValue: true,
      },
      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: true,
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
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal(
          "CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP",
        ),
      },
    });

    // Add indexes
    await queryInterface.addIndex(
      "message_template",
      ["companyInformationId", "type"],
      {
        name: "idx_company_type",
      },
    );
    await queryInterface.addIndex(
      "message_template",
      ["companyInformationId", "isDefault"],
      {
        name: "idx_company_default",
      },
    );
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("message_template");
  },
};
