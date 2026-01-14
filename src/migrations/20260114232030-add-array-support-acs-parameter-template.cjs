"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("acs_parameter_template", "isArray", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      after: "category",
    });

    await queryInterface.addColumn("acs_parameter_template", "basePath", {
      type: Sequelize.STRING(500),
      allowNull: true,
      after: "isArray",
    });

    await queryInterface.addColumn("acs_parameter_template", "fieldMappings", {
      type: Sequelize.JSON,
      allowNull: true,
      after: "basePath",
    });

    await queryInterface.addColumn(
      "acs_parameter_template",
      "displayTemplate",
      {
        type: Sequelize.STRING(100),
        allowNull: false,
        defaultValue: "card",
        after: "fieldMappings",
      }
    );
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn(
      "acs_parameter_template",
      "displayTemplate"
    );
    await queryInterface.removeColumn(
      "acs_parameter_template",
      "fieldMappings"
    );
    await queryInterface.removeColumn("acs_parameter_template", "basePath");
    await queryInterface.removeColumn("acs_parameter_template", "isArray");
  },
};
