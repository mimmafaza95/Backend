"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const [tek] = await queryInterface.sequelize.query(
      "SELECT id, permissions FROM roles WHERE name = 'Teknisi' AND isSystem = 1",
    );
    if (tek && tek.length) {
      const perms = (tek[0].permissions || "")
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)
        .filter((p) => p !== "vendor_task_manajement_update");
      if (!perms.includes("vendor_task_manajement_index")) {
        perms.push("vendor_task_manajement_index");
      }
      await queryInterface.sequelize.query(
        "UPDATE roles SET permissions = :p WHERE id = :id",
        { replacements: { p: perms.join(","), id: tek[0].id } },
      );
    }

    const [cs] = await queryInterface.sequelize.query(
      "SELECT id, permissions FROM roles WHERE name = 'CS' AND isSystem = 1",
    );
    if (cs && cs.length) {
      const perms = (cs[0].permissions || "")
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      if (!perms.includes("vendor_task_manajement_index")) {
        perms.push("vendor_task_manajement_index");
      }
      await queryInterface.sequelize.query(
        "UPDATE roles SET permissions = :p WHERE id = :id",
        { replacements: { p: perms.join(","), id: cs[0].id } },
      );
    }
  },

  async down(queryInterface) {
    const [tek] = await queryInterface.sequelize.query(
      "SELECT id, permissions FROM roles WHERE name = 'Teknisi' AND isSystem = 1",
    );
    if (tek && tek.length) {
      const perms = (tek[0].permissions || "").split(",").map((p) => p.trim()).filter(Boolean);
      if (!perms.includes("vendor_task_manajement_update")) perms.push("vendor_task_manajement_update");
      await queryInterface.sequelize.query(
        "UPDATE roles SET permissions = :p WHERE id = :id",
        { replacements: { p: perms.join(","), id: tek[0].id } },
      );
    }
  },
};
