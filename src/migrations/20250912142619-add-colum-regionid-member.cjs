'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.addColumn('member', 'vendorRegionId', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: 'vendor_region',
        key: 'id'
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendorRegionId', 'member');
  }
};
