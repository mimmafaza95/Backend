'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('journal_voucher_detail', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      chartOfAccountId: {
        type: Sequelize.INTEGER,
        references : {
          key : 'id',
          model : 'chart_of_account'
        },
        onDelete : "SET NULL",
      },
      amountType : {
        type: Sequelize.ENUM(['DEBIT','CREDIT'])
      },
      debit : {
        type: Sequelize.DECIMAL(15,2)
      },
      credit : {
        type: Sequelize.DECIMAL(15,2)
      },
      description: {
        type: Sequelize.TEXT('long')
      },
      journalVoucherId: {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'journal_voucher'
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
    await queryInterface.dropTable('journal_voucher_detail');
  }
};
