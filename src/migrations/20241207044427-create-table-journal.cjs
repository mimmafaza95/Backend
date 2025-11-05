'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('journal_voucher', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      number: {
        type: Sequelize.STRING
      },
      totalDebit : {
        type: Sequelize.DECIMAL(15,2)
      },
      totalCredit : {
        type: Sequelize.DECIMAL(15,2)
      },
      transDate: {
        type: Sequelize.DATEONLY
      },
      referenceTable: {
        type: Sequelize.STRING
      },
      referenceId: {
        type: Sequelize.INTEGER
      },
      transactionType : {
        type : Sequelize.ENUM(['CSB','VO','VG','VR','JV','VS'])
      },
      transactionTypeName : {
        type: Sequelize.STRING
      },
      description: {
        type: Sequelize.TEXT('long')
      },
      vendorId: {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'vendor'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      userId : {
        type : Sequelize.INTEGER,
        references: {
          key: 'id',
          model : 'users'
        },
        onDelete: "CASCADE",
        onUpdate : "CASCADE"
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
    await queryInterface.dropTable('journal_voucher');
  }
};
