"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Add columns to task_replay for live chat
    await queryInterface.addColumn("task_replay", "isRead", {
      type: Sequelize.TINYINT(1),
      defaultValue: 0,
      allowNull: true,
    });

    await queryInterface.addColumn("task_replay", "channel", {
      type: Sequelize.STRING(50),
      defaultValue: "web",
      allowNull: true,
    });

    // Add columns to whatsapp_history for live chat integration
    await queryInterface.addColumn("whatsapp_history", "taskManagementId", {
      type: Sequelize.STRING(255),
      allowNull: true,
    });

    await queryInterface.addColumn("whatsapp_history", "memberId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await queryInterface.addColumn("whatsapp_history", "isRead", {
      type: Sequelize.TINYINT(1),
      defaultValue: 0,
      allowNull: true,
    });

    // Add indexes for performance
    await queryInterface.addIndex("task_replay", ["taskManagementId", "channel"], {
      name: "idx_task_replay_task_channel",
    });

    await queryInterface.addIndex("task_replay", ["isRead"], {
      name: "idx_task_replay_isRead",
    });

    await queryInterface.addIndex("whatsapp_history", ["taskManagementId"], {
      name: "idx_whatsapp_history_task",
    });

    await queryInterface.addIndex("whatsapp_history", ["memberId"], {
      name: "idx_whatsapp_history_member",
    });

    await queryInterface.addIndex("whatsapp_history", ["from", "to"], {
      name: "idx_whatsapp_history_from_to",
    });
  },

  async down(queryInterface, Sequelize) {
    // Remove indexes
    await queryInterface.removeIndex("task_replay", "idx_task_replay_task_channel");
    await queryInterface.removeIndex("task_replay", "idx_task_replay_isRead");
    await queryInterface.removeIndex("whatsapp_history", "idx_whatsapp_history_task");
    await queryInterface.removeIndex("whatsapp_history", "idx_whatsapp_history_member");
    await queryInterface.removeIndex("whatsapp_history", "idx_whatsapp_history_from_to");

    // Remove columns from whatsapp_history
    await queryInterface.removeColumn("whatsapp_history", "isRead");
    await queryInterface.removeColumn("whatsapp_history", "memberId");
    await queryInterface.removeColumn("whatsapp_history", "taskManagementId");

    // Remove columns from task_replay
    await queryInterface.removeColumn("task_replay", "channel");
    await queryInterface.removeColumn("task_replay", "isRead");
  },
};
