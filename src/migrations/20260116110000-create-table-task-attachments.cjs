"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("task_attachments", {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        allowNull: false,
        primaryKey: true,
      },
      fileName: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      filePath: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      },
      fileType: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      fileSize: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      fileUrl: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      },
      previewUrl: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      },
      taskManagementId: {
        type: Sequelize.UUID,
        references: {
          model: "task_management",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
        allowNull: true,
      },
      taskReplayId: {
        type: Sequelize.INTEGER,
        references: {
          model: "task_replay",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
        allowNull: true,
      },
      uploadedBy: {
        type: Sequelize.INTEGER,
        references: {
          model: "users",
          key: "id",
        },
        onDelete: "SET NULL",
        onUpdate: "CASCADE",
        allowNull: true,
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
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("task_attachments");
  },
};
