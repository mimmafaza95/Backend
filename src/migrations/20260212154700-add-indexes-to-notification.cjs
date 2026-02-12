"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Indexes for notification table
    await queryInterface.addIndex("notification", ["userId"], {
      name: "notification_user_id_idx",
    });
    await queryInterface.addIndex("notification", ["readAt"], {
      name: "notification_read_at_idx",
    });
    await queryInterface.addIndex("notification", ["createdAt"], {
      name: "notification_created_at_idx",
    });

    // Composite index for fetching unread notifications for a specific user
    await queryInterface.addIndex("notification", ["userId", "readAt"], {
      name: "notification_unread_idx",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeIndex(
      "notification",
      "notification_user_id_idx",
    );
    await queryInterface.removeIndex(
      "notification",
      "notification_read_at_idx",
    );
    await queryInterface.removeIndex(
      "notification",
      "notification_created_at_idx",
    );
    await queryInterface.removeIndex("notification", "notification_unread_idx");
  },
};
