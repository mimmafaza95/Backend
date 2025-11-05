'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor_odp', 'vendorOdpId', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: 'vendor_odp',
        key: 'id'
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });

    await queryInterface.addColumn('vendor_odp', 'imageOdp', {
      type: Sequelize.STRING,
      allowNull: true,
    });
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendorOdpId', 'vendor_odp');
    await queryInterface.removeColumn('imageOdp', 'vendor_odp');
  }
};
