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
          "vendor_customer_index", "vendor_customer_create", "vendor_customer_update", "vendor_customer_delete", "vendor_customer_dashboard", "vendor_customer_config",
          "vendor_task_manajement_index", "vendor_task_manajement_create", "vendor_task_manajement_update", "vendor_task_manajement_delete",
          "vendor_history_payment", "vendor_history_payment_create", "vendor_history_payment_update", "vendor_history_payment_delete", "approve_history_payment",
          "vendor_package_index", "vendor_package_create", "vendor_package_update", "vendor_package_delete",
          "vendor_package_hotspot", "vendor_package_hotspot_create", "vendor_package_hotspot_update", "vendor_package_hotspot_delete",
          "vendor_router_index", "vendor_router_create", "vendor_router_update", "vendor_router_delete",
          "vendor_odp_index", "vendor_odp_create", "vendor_odp_update", "vendor_odp_delete",
          "vendor_region_index", "vendor_region_create", "vendor_region_update", "vendor_region_delete",
          "user_management"
        ].join(","),
        isSystem: true,
        companyId: null,
        createdBy: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        name: "Penagih",
        description: "Role penagih dengan akses ke fitur pembayaran dan keuangan",
        permissions: [
          "vendor_customer_index",
          "vendor_history_payment", "vendor_history_payment_create", "vendor_history_payment_update", "vendor_history_payment_delete", "approve_history_payment",
          "vendor_finance_index",
          "vendor_coa_index"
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
          "vendor_customer_index",
          "vendor_task_manajement_index", "vendor_task_manajement_create", "vendor_task_manajement_update", "vendor_task_manajement_delete",
          "vendor_router_index",
          "vendor_odp_index", "vendor_odp_create", "vendor_odp_update", "vendor_odp_delete",
          "vendor_acs_index", "vendor_acs_create", "vendor_acs_update", "vendor_acs_delete",
          "vendor_mikrotik_log_index"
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
          "vendor_customer_index", "vendor_customer_create", "vendor_customer_update",
          "whatsapp_bot_index", "whatsapp_bot_create", "whatsapp_bot_update", "whatsapp_bot_delete",
          "whatsapp_config_index",
          "vendor_message_template_index", "vendor_message_template_create", "vendor_message_template_update", "vendor_message_template_delete"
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
