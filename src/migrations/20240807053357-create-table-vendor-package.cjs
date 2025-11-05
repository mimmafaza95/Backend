'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('vendor_package', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      name: {
        type: Sequelize.STRING
      },
      profileId: {
        type: Sequelize.STRING
      },
      profile: {
        type: Sequelize.STRING
      },
      price: {
        type: Sequelize.FLOAT
      },
      rateLimit: {
        type: Sequelize.STRING
      },
      sessionTimeout: {
        type: Sequelize.STRING
      },
      packageType: {
        type: Sequelize.STRING
      },
      type: {
        type: Sequelize.STRING
      },
      vendorId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'vendor'
        },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('vendor_package');
  }
};
