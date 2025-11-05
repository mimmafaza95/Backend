'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('vendor_voucher', {
      id: {
        type: Sequelize.STRING,
        allowNull: false,
        primaryKey: true
      },
      name : {
        type : Sequelize.STRING
      },
      isUsername : {
        type : Sequelize.BOOLEAN
      },
      isPassword : {
        type : Sequelize.BOOLEAN
      },
      price : {
        type : Sequelize.FLOAT
      },
      serverProfile : {
        type: Sequelize.TEXT('long')
      },
      profile : {
        type : Sequelize.STRING
      },
      duration : {
        type : Sequelize.STRING
      },
      description : {
        type : Sequelize.STRING
      },
      status : {
        type : Sequelize.INTEGER
      },
      vendorId : {
        type : Sequelize.INTEGER,
        references: {
          key : 'id',
          model : 'vendor'
        },
        onUpdate : 'CASCADE',
        onDelete : 'CASCADE'
      },
      voucherLength : {
        type : Sequelize.INTEGER,
        allowNull: true
      },
      combination : {
        type : Sequelize.INTEGER,
        allowNull: true
      },
      prefix : {
        type : Sequelize.STRING,
        allowNull: true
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
    await queryInterface.dropTable('vendor_voucher');
  }
};
