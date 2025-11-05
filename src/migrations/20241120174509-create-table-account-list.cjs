'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('account_list', {
      id: {
        type: Sequelize.STRING,
        allowNull: false,
        primaryKey: true
      },
      username: {
        type: Sequelize.STRING
      },
      password: {
        type: Sequelize.STRING
      },
      profile: {
        type: Sequelize.STRING
      },
      duration: {
        type: Sequelize.STRING
      },
      durationView: {
        type: Sequelize.STRING
      },
      status: {
        type: Sequelize.INTEGER
      },
      accountType: {
        type: Sequelize.ENUM(['customer', 'voucher'])
      },
      vendorId: {
        type: Sequelize.STRING
      },
      voucherGeneratorId: {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'voucher_generator'
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE"
      },
      memberId : {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'member'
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
    await queryInterface.dropTable('account_list');
  }
};
