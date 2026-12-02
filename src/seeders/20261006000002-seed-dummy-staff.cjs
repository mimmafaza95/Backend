"use strict";

const bcrypt = require("bcryptjs");

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    let [ispRows] = await queryInterface.sequelize.query(
      "SELECT id FROM users WHERE email = 'admin@industriquality.id' LIMIT 1",
    );
    if (!ispRows?.length) {
      [ispRows] = await queryInterface.sequelize.query(
        "SELECT id FROM users WHERE role = 'isp' ORDER BY id ASC LIMIT 1",
      );
    }
    if (!ispRows?.length) {
      [ispRows] = await queryInterface.sequelize.query(
        "SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1",
      );
    }
    const ispId = ispRows?.[0]?.id;
    if (!ispId) {
      console.log("[seed-dummy-staff] Akun ISP tidak ditemukan, dilewati.");
      return;
    }

    const [mtRows] = await queryInterface.sequelize.query(
      "SELECT id FROM vendor_mikrotik WHERE userId = :ispId",
      { replacements: { ispId } },
    );
    const mikrotikAccessList = mtRows.map((r) => r.id).join(",");

    const [roleRows] = await queryInterface.sequelize.query(
      "SELECT name, permissions FROM roles WHERE isSystem = 1",
    );
    const rolePerms = {};
    roleRows.forEach((r) => { rolePerms[r.name] = r.permissions; });

    const staffDefs = [
      { name: "Admin Operasional", email: "admin.ops@industriquality.id", whatsappNo: "081200000001", roleName: "Admin", canSendWa: true },
      { name: "Budi Santoso", email: "teknisi1@industriquality.id", whatsappNo: "081200000002", roleName: "Teknisi", canSendWa: true },
      { name: "Agus Pratama", email: "teknisi2@industriquality.id", whatsappNo: "081200000003", roleName: "Teknisi", canSendWa: true },
      { name: "Siti Rahayu", email: "cs@industriquality.id", whatsappNo: "081200000004", roleName: "CS", canSendWa: true },
    ];

    const emails = staffDefs.map((s) => s.email);
    const [existing] = await queryInterface.sequelize.query(
      "SELECT email FROM users WHERE email IN (:emails)",
      { replacements: { emails } },
    );
    const existingEmails = new Set(existing.map((e) => e.email));
    const toCreate = staffDefs.filter((s) => !existingEmails.has(s.email));
    if (toCreate.length === 0) {
      console.log("[seed-dummy-staff] Staff dummy sudah ada, dilewati.");
      return;
    }

    const password = await bcrypt.hash("Staff#2026", 10);

    await queryInterface.bulkInsert(
      "users",
      toCreate.map((s) => ({
        name: s.name,
        email: s.email,
        password,
        role: "vendor",
        roleName: s.roleName,
        userId: ispId,
        isOnline: false,
        lastOnline: now,
        verifiedAt: now,
        createdAt: now,
        updatedAt: now,
      })),
    );

    const createdEmails = toCreate.map((s) => s.email);
    const [created] = await queryInterface.sequelize.query(
      "SELECT id, email FROM users WHERE email IN (:createdEmails)",
      { replacements: { createdEmails } },
    );

    await queryInterface.bulkInsert(
      "user_permissions",
      created.map((u) => {
        const def = toCreate.find((s) => s.email === u.email);
        return {
          name: rolePerms[def.roleName] || null,
          mikrotikAccessList,
          whatsappNo: def.whatsappNo,
          regionAccessList: null,
          userId: u.id,
          salaryType: "commission",
          feeAmount: 0,
          canSendWa: def.canSendWa,
          createdAt: now,
          updatedAt: now,
        };
      }),
    );

    console.log(`[seed-dummy-staff] ${toCreate.length} staff dummy dibuat.`);
  },

  async down(queryInterface) {
    const emails = [
      "admin.ops@industriquality.id",
      "teknisi1@industriquality.id",
      "teknisi2@industriquality.id",
      "cs@industriquality.id",
    ];
    await queryInterface.sequelize.query(
      "DELETE FROM user_permissions WHERE userId IN (SELECT id FROM users WHERE email IN (:emails))",
      { replacements: { emails } },
    );
    await queryInterface.bulkDelete("users", { email: emails });
  },
};
