"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Indexes for history_payment
    await queryInterface.addIndex("history_payment", ["invoiceId"], {
      name: "history_payment_invoice_id_idx",
    });
    await queryInterface.addIndex("history_payment", ["status"], {
      name: "history_payment_status_idx",
    });
    await queryInterface.addIndex("history_payment", ["paymentType"], {
      name: "history_payment_type_idx",
    });
    await queryInterface.addIndex("history_payment", ["vendorId"], {
      name: "history_payment_vendor_id_idx",
    });
    await queryInterface.addIndex("history_payment", ["userId"], {
      name: "history_payment_user_id_idx",
    });
    await queryInterface.addIndex("history_payment", ["monthYear"], {
      name: "history_payment_month_year_idx",
    });
    await queryInterface.addIndex("history_payment", ["createdAt"], {
      name: "history_payment_created_at_idx",
    });

    // Composite index for dashboard queries which often filter by vendor, status, and type
    await queryInterface.addIndex(
      "history_payment",
      ["vendorId", "status", "paymentType"],
      { name: "history_payment_dashboard_idx" },
    );

    // Indexes for member
    await queryInterface.addIndex("member", ["vendorId"], {
      name: "member_vendor_id_idx",
    });
    await queryInterface.addIndex("member", ["status"], {
      name: "member_status_idx",
    });
    await queryInterface.addIndex("member", ["isolir"], {
      name: "member_isolir_idx",
    });
    await queryInterface.addIndex("member", ["username"], {
      name: "member_username_idx",
    });

    // Indexes for log_activity
    await queryInterface.addIndex("log_activity", ["userId"], {
      name: "log_activity_user_id_idx",
    });
    await queryInterface.addIndex("log_activity", ["createdAt"], {
      name: "log_activity_created_at_idx",
    });

    // Indexes for account_list
    await queryInterface.addIndex("account_list", ["voucherGeneratorId"], {
      name: "account_list_generator_id_idx",
    });
    await queryInterface.addIndex("account_list", ["status"], {
      name: "account_list_status_idx",
    });
    await queryInterface.addIndex("account_list", ["username"], {
      name: "account_list_username_idx",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_invoice_id_idx",
    );
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_status_idx",
    );
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_type_idx",
    );
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_vendor_id_idx",
    );
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_user_id_idx",
    );
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_month_year_idx",
    );
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_created_at_idx",
    );
    await queryInterface.removeIndex(
      "history_payment",
      "history_payment_dashboard_idx",
    );

    await queryInterface.removeIndex("member", "member_vendor_id_idx");
    await queryInterface.removeIndex("member", "member_status_idx");
    await queryInterface.removeIndex("member", "member_isolir_idx");
    await queryInterface.removeIndex("member", "member_username_idx");

    await queryInterface.removeIndex(
      "log_activity",
      "log_activity_user_id_idx",
    );
    await queryInterface.removeIndex(
      "log_activity",
      "log_activity_created_at_idx",
    );

    await queryInterface.removeIndex(
      "account_list",
      "account_list_generator_id_idx",
    );
    await queryInterface.removeIndex("account_list", "account_list_status_idx");
    await queryInterface.removeIndex(
      "account_list",
      "account_list_username_idx",
    );
  },
};
