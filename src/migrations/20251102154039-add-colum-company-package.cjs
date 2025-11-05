'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor_package', 'companyInformationId', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: 'company_information',
        key: 'id'
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE'
    });
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.removeColumn('companyInformationId', 'vendor_package');
  }
};
