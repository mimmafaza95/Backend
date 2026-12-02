"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const slug = "live_chat_view";

    await queryInterface.sequelize.query(
      "UPDATE roles SET permissions = CONCAT(permissions, ',', :slug) WHERE name = 'Admin' AND isSystem = 1 AND permissions NOT LIKE '%live_chat_view%'",
      { replacements: { slug } },
    );

    await queryInterface.sequelize.query(
      "UPDATE user_permissions up JOIN users u ON u.id = up.userId SET up.name = CONCAT(up.name, ',', :slug) WHERE u.roleName = 'Admin' AND up.name IS NOT NULL AND up.name NOT LIKE '%live_chat_view%'",
      { replacements: { slug } },
    );
  },

  async down() {},
};
