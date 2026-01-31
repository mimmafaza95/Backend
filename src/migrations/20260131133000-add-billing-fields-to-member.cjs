"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("member", "billingType", {
      type: Sequelize.STRING,
      allowNull: true,
      defaultValue: "postpaid",
    });
    await queryInterface.addColumn("member", "dueDateInterval", {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: 5,
    });
    await queryInterface.addColumn("member", "isolirInterval", {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: 3,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("member", "billingType");
    await queryInterface.removeColumn("member", "dueDateInterval");
    await queryInterface.removeColumn("member", "isolirInterval");
  },
};
