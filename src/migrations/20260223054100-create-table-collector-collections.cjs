"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("collector_collections", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      vendorId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "vendor",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      collectorId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "users",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      memberId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "member",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      historyPaymentId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "history_payment",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      amount: {
        type: Sequelize.FLOAT,
        allowNull: false,
        defaultValue: 0,
      },
      commissionEarned: {
        type: Sequelize.FLOAT,
        allowNull: false,
        defaultValue: 0,
      },
      status: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
        comment: "1: Collected, 2: Deposited, 3: Verified",
      },
      paymentImage: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      },
      depositDate: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      verifiedDate: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      journalVoucherId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "journal_voucher",
          key: "id",
        },
        onDelete: "SET NULL",
        onUpdate: "CASCADE",
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    // Add indexes for performance
    await queryInterface.addIndex("collector_collections", ["collectorId"]);
    await queryInterface.addIndex("collector_collections", ["vendorId"]);
    await queryInterface.addIndex("collector_collections", ["status"]);
    await queryInterface.addIndex("collector_collections", [
      "journalVoucherId",
    ]);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("collector_collections");
  },
};
