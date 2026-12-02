"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const taskSlugs =
      "vendor_task_manajement_index,vendor_task_manajement_create,vendor_task_manajement_update,vendor_task_manajement_delete";

    // 1. Role "Admin" (system) ditambah slug Manajemen Tugas.
    await queryInterface.sequelize.query(
      "UPDATE roles SET permissions = CONCAT(permissions, ',', :slugs) WHERE name = 'Admin' AND isSystem = 1 AND permissions NOT LIKE '%vendor_task_manajement_index%'",
      { replacements: { slugs: taskSlugs } },
    );

    // 2. Sub-akun ber-role "Admin" di-update snapshot user_permissions-nya.
    await queryInterface.sequelize.query(
      "UPDATE user_permissions up JOIN users u ON u.id = up.userId SET up.name = CONCAT(up.name, ',', :slugs) WHERE u.roleName = 'Admin' AND up.name IS NOT NULL AND up.name NOT LIKE '%vendor_task_manajement_index%'",
      { replacements: { slugs: taskSlugs } },
    );
  },

  async down(queryInterface) {
    // Tidak perlu revert penuh; biarkan slug tambahan (non-destruktif).
  },
};
