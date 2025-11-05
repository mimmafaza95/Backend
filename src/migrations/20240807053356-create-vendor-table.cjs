'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('vendor', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      vendorCode: {
        type: Sequelize.STRING
      },
      name: {
        type: Sequelize.STRING
      },
      email: {
        type: Sequelize.STRING
      },
      whatsappNo : {
        type : Sequelize.STRING
      },
      timeZone : {
        type : Sequelize.STRING
      },
      address : {
        type: Sequelize.TEXT('long')
      },
      status: {
        type: Sequelize.INTEGER
      },
      userId: {
        type: Sequelize.INTEGER,
        references : {
          id : 'id',
          model : 'users'
        },
        onDelete : 'CASCADE',
        onUpdate : 'CASCADE'
      },
      vendorLogo: {
        type: Sequelize.TEXT('long')
      },
      balance: {
        type: Sequelize.FLOAT,
        defaultValue : 0
      },
      vendorMikrotikId : {
        type : Sequelize.INTEGER,
        references: {
          id : 'id',
          model : 'vendor_mikrotik'
        },
        onDelete: 'CASCADE',
        onUpdate : 'CASCADE'
      },
      sessionToken: {
        type: Sequelize.TEXT('long')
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
    await queryInterface.dropTable('vendor');
  }
};