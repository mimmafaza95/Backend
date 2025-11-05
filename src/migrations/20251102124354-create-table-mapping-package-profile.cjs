'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('mapping_profile', {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      profile: {
        type: Sequelize.STRING,
        allowNull: true
      },
      profileId: {
        type: Sequelize.STRING,
        allowNull: true
      },
      vendorMikrotikId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'vendor_mikrotik',
          key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      vendorPackageId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'vendor_package',
          key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('mapping_profile');
  }
};
