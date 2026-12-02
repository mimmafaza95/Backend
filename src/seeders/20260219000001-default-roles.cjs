"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // Role templates dengan permissions sesuai dengan yang ada di frontend
    const roleTemplates = [
      {
        name: "Admin",
        description: "Role admin dengan akses penuh ke fitur utama",
        permissions: [
          "dashboard_view",
          "customer_view", "customer_create", "customer_update", "customer_delete", "customer_dashboard", "customer_remote",
          "mitra_view", "mitra_create", "mitra_update", "mitra_delete",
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
          "vendor_task_manajement_index", "vendor_task_manajement_create", "vendor_task_manajement_update", "vendor_task_manajement_delete",
          "live_chat_view"
        ].join(","),
        isSystem: true,
        companyId: null,
        createdBy: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Teknisi",
        description: "Role teknisi dengan akses ke fitur teknis dan maintenance",
        permissions: [
          "dashboard_view",
          "customer_view", "customer_dashboard",
          "mikrotik_view", "mikrotik_log",
          "odp_view",
          "region_view",
          "vendor_task_manajement_index"
        ].join(","),
        isSystem: true,
        companyId: null,
        createdBy: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "CS",
        description: "Role customer service dengan akses ke fitur pelanggan dan komunikasi",
        permissions: [
          "dashboard_view",
          "customer_view", "customer_create", "customer_update",
          "transaction_view",
          "report_view",
          "vendor_task_manajement_index"
        ].join(","),
        isSystem: true,
        companyId: null,
        createdBy: null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    // Insert role templates
    await queryInterface.bulkInsert("roles", roleTemplates);
  },

  async down(queryInterface, Sequelize) {
    // Delete system roles only
    await queryInterface.bulkDelete("roles", { isSystem: true });
  },
};
