'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('voucher_generator', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      ticketCode: {
        type: Sequelize.STRING
      },
      isPassword: {
        type: Sequelize.BOOLEAN
      },
      profile: {
        type: Sequelize.STRING
      },
      duration: {
        type: Sequelize.STRING
      },
      voucherLength: {
        type: Sequelize.INTEGER
      },
      prefix: {
        type: Sequelize.STRING
      },
      combination: {
        type: Sequelize.STRING
      },
      voucherAmount: {
        type: Sequelize.INTEGER
      },
      price: {
        type: Sequelize.FLOAT
      },
      resellerPrice: {
        type: Sequelize.FLOAT
      },
      totalPrice: {
        type: Sequelize.FLOAT
      },
      status: {
        type: Sequelize.STRING
      },
      statusGenerate: {
        type: Sequelize.INTEGER
      },
      useRadius: {
        type: Sequelize.BOOLEAN
      },
      mikrotikList: {
        type: Sequelize.STRING
      },
      voucherDescription: {
        type: Sequelize.STRING
      },
      userId: {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'users',
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE"
      },
      lockMacAddress : {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue : false
      },
      resellerId: {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'users',
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE"
      },
      vendorId: {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'vendor',
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE"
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
    await queryInterface.dropTable('voucher_generator');
  }
};
