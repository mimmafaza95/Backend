'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    try {
      await queryInterface.addColumn('vendor_mikrotik', 'dstPort', {
        type: Sequelize.TEXT('long'),
        allowNull: true,
      });
    } catch (e) {
      console.log("Column dstPort already exists, skipping.");
    }
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.removeColumn('dstPort', 'vendor_mikrotik');
  }
};
