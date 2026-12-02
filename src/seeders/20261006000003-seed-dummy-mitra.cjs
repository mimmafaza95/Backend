"use strict";

const bcrypt = require("bcryptjs");

const MITRA_PERMISSIONS = [
  "dashboard_view",
  "customer_view", "customer_create", "customer_update", "customer_delete", "customer_dashboard", "customer_remote",
  "transaction_view", "transaction_create", "transaction_update", "transaction_delete", 
  "report_view",
  "mikrotik_view", "mikrotik_create", "mikrotik_update", "mikrotik_delete", "mikrotik_log",
  "package_view", "package_create", "package_update", "package_delete",
  "region_view", "region_create", "region_update", "region_delete",
  "odp_view", "odp_create", "odp_update", "odp_delete",
  "smtp_view", "smtp_create", "smtp_update", "smtp_delete",
  "voucher_view", "voucher_create", "voucher_update", "voucher_delete",
  "setting_view", "setting_update",
  "user_manager_view", "user_manager_create", "user_manager_update", "user_manager_delete",
].join(",");

const MITRA_DEFS = [
  { name: "RT/RW Net Sukamaju", email: "mitra.sukamaju@industriquality.id", whatsappNo: "081300000001", vendorCode: "MITRA-SKMJ", address: "Jl. Sukamaju No. 10, Bandung", status: 1 },
  { name: "RT/RW Net Melati", email: "mitra.melati@industriquality.id", whatsappNo: "081300000002", vendorCode: "MITRA-MLTI", address: "Jl. Melati Raya No. 25, Jakarta", status: 1 },
  { name: "RT/RW Net Kenanga", email: "mitra.kenanga@industriquality.id", whatsappNo: "081300000003", vendorCode: "MITRA-KNGA", address: "Jl. Kenanga No. 7, Surabaya", status: 0 },
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    let [ispRows] = await queryInterface.sequelize.query(
      "SELECT id FROM users WHERE email = 'admin@industriquality.id' LIMIT 1",
    );
    if (!ispRows?.length) {
      [ispRows] = await queryInterface.sequelize.query("SELECT id FROM users WHERE role = 'isp' ORDER BY id ASC LIMIT 1");
    }
    const ispId = ispRows?.[0]?.id;
    if (!ispId) {
      console.log("[seed-dummy-mitra] Akun ISP tidak ditemukan, dilewati.");
      return;
    }

    const emails = MITRA_DEFS.map((m) => m.email);
    const [existing] = await queryInterface.sequelize.query(
      "SELECT email FROM users WHERE email IN (:emails)",
      { replacements: { emails } },
    );
    const existingEmails = new Set(existing.map((e) => e.email));
    const toCreate = MITRA_DEFS.filter((m) => !existingEmails.has(m.email));
    if (toCreate.length === 0) {
      console.log("[seed-dummy-mitra] Mitra dummy sudah ada, dilewati.");
      return;
    }

    const password = await bcrypt.hash("Mitra#2026", 10);

    await queryInterface.bulkInsert(
      "users",
      toCreate.map((m) => ({
        name: m.name,
        email: m.email,
        password,
        role: "vendor",
        roleName: "Full Admin",
        referralCode: m.vendorCode,
        isOnline: false,
        lastOnline: now,
        verifiedAt: now,
        createdAt: now,
        updatedAt: now,
      })),
    );

    const [createdUsers] = await queryInterface.sequelize.query(
      "SELECT id, email FROM users WHERE email IN (:emails)",
      { replacements: { emails: toCreate.map((m) => m.email) } },
    );

    await queryInterface.bulkInsert(
      "user_permissions",
      createdUsers.map((u) => ({
        name: MITRA_PERMISSIONS,
        mikrotikAccessList: "",
        whatsappNo: toCreate.find((m) => m.email === u.email)?.whatsappNo || null,
        regionAccessList: null,
        userId: u.id,
        salaryType: "commission",
        feeAmount: 0,
        canSendWa: false,
        createdAt: now,
        updatedAt: now,
      })),
    );

    await queryInterface.bulkInsert(
      "rekening_vendor",
      createdUsers.map((u) => ({
        name: toCreate.find((m) => m.email === u.email)?.name || null,
        balance: 0,
        vendorPaymentType: "default",
        userId: u.id,
        createdAt: now,
        updatedAt: now,
      })),
    );

    await queryInterface.bulkInsert(
      "company_information",
      createdUsers.map((u) => {
        const m = toCreate.find((x) => x.email === u.email);
        return {
          userId: u.id,
          ispId,
          name: m.name,
          email: m.email,
          vendorCode: m.vendorCode,
          whatsappNo: m.whatsappNo,
          address: m.address,
          timeZone: "Asia/Jakarta",
          status: m.status,
          wa_balance: 0,
          createdAt: now,
          updatedAt: now,
        };
      }),
    );

    const [createdCompanies] = await queryInterface.sequelize.query(
      "SELECT id, userId, name, vendorCode FROM company_information WHERE userId IN (:ids)",
      { replacements: { ids: createdUsers.map((u) => u.id) } },
    );

    await queryInterface.bulkInsert(
      "vendor",
      createdCompanies.map((ci) => {
        const m = toCreate.find((x) => x.vendorCode === ci.vendorCode);
        return {
          userId: ci.userId,
          companyInformationId: ci.id,
          name: ci.name,
          vendorCode: ci.vendorCode,
          email: m.email,
          whatsappNo: m.whatsappNo,
          address: m.address,
          timeZone: "Asia/Jakarta",
          status: m.status,
          balance: 0,
          balance_pending: 0,
          createdAt: now,
          updatedAt: now,
        };
      }),
    );

    const [createdVendors] = await queryInterface.sequelize.query(
      "SELECT id, userId, vendorCode FROM vendor WHERE userId IN (:ids)",
      { replacements: { ids: createdUsers.map((u) => u.id) } },
    );

    await queryInterface.bulkInsert(
      "member",
      createdVendors.map((v) => {
        return {
          username: v.vendorCode,
          memberType: "ppoe",
          vendorId: v.id,
          userId: v.userId,
          billingDate: "15",
          billingType: "fixed",
          dueDateInterval: 5,
          isolirInterval: 3,
          createInvoice: 1,
          autoSuspend: 1,
          status: 1,
          isConnected: 0,
          isMitraDefault: 1,
          createdAt: now,
          updatedAt: now,
        };
      }),
    );

    console.log(`[seed-dummy-mitra] ${toCreate.length} mitra dummy dibuat.`);
  },

  async down(queryInterface) {
    const emails = MITRA_DEFS.map((m) => m.email);
    const sub = "SELECT id FROM users WHERE email IN (:emails)";
    await queryInterface.sequelize.query(`DELETE FROM member WHERE userId IN (${sub})`, { replacements: { emails } });
    await queryInterface.sequelize.query(`DELETE FROM rekening_vendor WHERE userId IN (${sub})`, { replacements: { emails } });
    await queryInterface.sequelize.query(`DELETE FROM user_permissions WHERE userId IN (${sub})`, { replacements: { emails } });
    await queryInterface.sequelize.query(`DELETE FROM vendor WHERE userId IN (${sub})`, { replacements: { emails } });
    await queryInterface.sequelize.query(`DELETE FROM company_information WHERE userId IN (${sub})`, { replacements: { emails } });
    await queryInterface.bulkDelete("users", { email: emails });
  },
};
