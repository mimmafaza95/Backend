'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.createTable('vendor_radius', { 
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      serverName : {
        type: Sequelize.STRING,
      },
      mikrotikIp : {
        type : Sequelize.STRING,
      },
      secret : {
        type : Sequelize.STRING,
      },
      vendorId: {
        type: Sequelize.INTEGER,
        references: {
          id: 'id',
          model: 'vendor'
        },
        onDelete: 'CASCADE',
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

  async down (queryInterface, Sequelize) {
    await queryInterface.dropTable('vendor_radius');
  }
};
