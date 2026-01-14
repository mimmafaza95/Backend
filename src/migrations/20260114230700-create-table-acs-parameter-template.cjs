"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("acs_parameter_template", {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      parameterPath: {
        type: Sequelize.STRING(500),
        allowNull: false,
      },
      label: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },
      scope: {
        type: Sequelize.ENUM("global", "device"),
        allowNull: false,
        defaultValue: "global",
      },
      isDefault: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      isEditable: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      sortOrder: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      category: {
        type: Sequelize.STRING(100),
        allowNull: true,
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
      deviceAcsId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "device_acs",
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

    // Add indexes for better query performance
    await queryInterface.addIndex(
      "acs_parameter_template",
      ["companyInformationId"],
      {
        name: "acs_parameter_template_company_id",
      }
    );

    await queryInterface.addIndex("acs_parameter_template", ["deviceAcsId"], {
      name: "acs_parameter_template_device_id",
    });

    await queryInterface.addIndex("acs_parameter_template", ["scope"], {
      name: "acs_parameter_template_scope",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("acs_parameter_template");
  },
};
