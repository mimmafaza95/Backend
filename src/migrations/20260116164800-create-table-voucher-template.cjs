"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("voucher_template", {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      name: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },
      htmlTemplate: {
        type: Sequelize.TEXT("long"),
        allowNull: false,
      },
      thumbnail: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      },
      isDefault: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      isActive: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      sortOrder: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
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
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    // Add index for company lookup
    await queryInterface.addIndex(
      "voucher_template",
      ["companyInformationId"],
      {
        name: "voucher_template_company_id",
      }
    );

    // Add index for default templates
    await queryInterface.addIndex("voucher_template", ["isDefault"], {
      name: "voucher_template_is_default",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("voucher_template");
  },
};
