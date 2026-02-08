"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("snmp_oids", {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
      },

      vendor: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },

      deviceType: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },

      metric: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },

      oid: {
        type: Sequelize.STRING(150),
        allowNull: false,
      },

      isTable: {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
      },

      description: {
        type: Sequelize.STRING(150),
        allowNull: true,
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
    await queryInterface.dropTable("snmp_oids");
  },
};
