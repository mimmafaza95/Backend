"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("ai_usage_log", {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "users", key: "id" },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      vendorMikrotikId: { type: Sequelize.INTEGER, allowNull: true },
      sessionId: { type: Sequelize.INTEGER, allowNull: true },
      messageId: { type: Sequelize.INTEGER, allowNull: true },
      model: { type: Sequelize.STRING, allowNull: true },
      promptTokens: { type: Sequelize.INTEGER, defaultValue: 0 },
      completionTokens: { type: Sequelize.INTEGER, defaultValue: 0 },
      reasoningTokens: { type: Sequelize.INTEGER, defaultValue: 0 },
      cachedTokens: { type: Sequelize.INTEGER, defaultValue: 0 },
      totalTokens: { type: Sequelize.INTEGER, defaultValue: 0 },
      costIdr: { type: Sequelize.FLOAT, defaultValue: 0 },
      isFree: { type: Sequelize.BOOLEAN, defaultValue: false },
      balanceBefore: { type: Sequelize.FLOAT, allowNull: true },
      balanceAfter: { type: Sequelize.FLOAT, allowNull: true },
      meta: { type: Sequelize.JSON, allowNull: true },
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

    await queryInterface.addIndex("ai_usage_log", ["userId"], {
      name: "ai_usage_log_user_id",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("ai_usage_log");
  },
};
