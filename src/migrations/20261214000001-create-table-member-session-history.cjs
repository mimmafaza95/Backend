"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("member_session_history")) return;

    await queryInterface.createTable("member_session_history", {
      id: {
        type: Sequelize.BIGINT,
        primaryKey: true,
        autoIncrement: true,
      },

      memberId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "member",
          key: "id",
        },
        onDelete: "CASCADE",
      },

      memberType: {
        type: Sequelize.ENUM("hotspot", "ppoe", "static"),
        allowNull: false,
      },

      username: {
        type: Sequelize.STRING,
        allowNull: false,
      },

      event: {
        type: Sequelize.ENUM("up", "down"),
        allowNull: false,
      },

      ipAddress: {
        type: Sequelize.STRING,
        allowNull: true,
      },

      macAddress: {
        type: Sequelize.STRING,
        allowNull: true,
      },

      interface: {
        type: Sequelize.STRING,
        allowNull: true,
      },

      routerIdentity: {
        type: Sequelize.STRING,
        allowNull: true,
      },

      durationSec: {
        type: Sequelize.BIGINT,
        allowNull: true,
        comment: "Durasi sesi (detik), diisi saat event down",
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

    await queryInterface.addIndex("member_session_history", ["memberId", "createdAt"]);
    await queryInterface.addIndex("member_session_history", ["username"]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("member_session_history");
  },
};
