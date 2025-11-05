'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.addColumn('vendor', 'whatsappModuleId', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: 'whatsapp_module',
        key: 'id'
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });

    await queryInterface.addColumn('vendor', 'bannerImage', {
      type: Sequelize.TEXT('long'),
      allowNull: true,
    });

    await queryInterface.addColumn('vendor', 'shopDescription', {
      type: Sequelize.TEXT('long'),
      allowNull: true,
    });
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.removeColumn('vendor', 'whatsappModuleId');
    await queryInterface.removeColumn('vendor', 'bannerImage');
    await queryInterface.removeColumn('vendor', 'shopDescription');
  }
};
