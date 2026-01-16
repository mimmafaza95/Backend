"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("voucher_template", "isPassword", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment:
        "true = template untuk voucher dengan password, false = hanya kode voucher",
    });

    // Add index for filtering
    await queryInterface.addIndex("voucher_template", ["isPassword"], {
      name: "idx_voucher_template_is_password",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeIndex(
      "voucher_template",
      "idx_voucher_template_is_password"
    );
    await queryInterface.removeColumn("voucher_template", "isPassword");
  },
};
