"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("olt_widgets", {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      title: {
        type: Sequelize.STRING(150),
        allowNull: false,
      },
      command: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      displayType: {
        type: Sequelize.ENUM("raw", "table", "metric", "group", "log", "code", "info"),
        defaultValue: "raw",
      },
      position: {
        type: Sequelize.INTEGER,
        defaultValue: 0,
      },
      snmpDeviceId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: "snmp_devices", key: "id" },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "company_information", key: "id" },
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
    await queryInterface.dropTable("olt_widgets");
  },
};
