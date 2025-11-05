'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('chart_of_account', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      accountNo : {
        type : Sequelize.STRING,
        allowNull : false,
        unique: true,
      },
      accountName : {
        type : Sequelize.STRING
      },
      accountType : {
        type : Sequelize.ENUM('Aset', 'Kewajiban', 'Pendapatan', 'Biaya')
      },
      description : {
        type : Sequelize.TEXT('long')
      },
      chartOfAccountId : {
        type : Sequelize.INTEGER,
        references : {
          key : 'id',
          model : 'chart_of_account'
        },
        onDelete : "CASCADE",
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
    await queryInterface.dropTable('chart_of_account');
  }
};
