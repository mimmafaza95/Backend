'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.createTable('rekening_vendor', { 
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      name : {
        type : Sequelize.STRING,
        allowNull: true
      },
      bank : {
        type: Sequelize.STRING,
        allowNull: true
      },
      accountNumber : {
        type: Sequelize.STRING
      },
      bankType : {
        type: Sequelize.STRING
      },
      key1 : {
        type : Sequelize.TEXT,
      },
      key2 : {
        type : Sequelize.TEXT
      },
      encryptCallback : {
        type : Sequelize.TEXT('long')
      },
      customerAdminFee : {
        type : Sequelize.FLOAT
      },
      balance : {
        type : Sequelize.FLOAT
      },
      vendorPaymentType : {
        type : Sequelize.STRING
      },
      userId : {
        type: Sequelize.INTEGER,
        references: {
          id : 'id',
          model : 'users'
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
      }
     });
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.dropTable('rekening_vendor');
  }
};
