'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor_subcription', 'price', {
      type: Sequelize.INTEGER,
      allowNull: true
    });
    await queryInterface.addColumn('member', 'memberId', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: 'member',
        key: 'id'
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendor_subcription', 'price');
    await queryInterface.removeColumn('member', 'memberId');
  }
};
