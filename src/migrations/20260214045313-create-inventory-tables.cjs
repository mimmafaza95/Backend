"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Inventory Items (Product Catalog)
    await queryInterface.createTable("inventory_items", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      companyId: {
        type: Sequelize.INTEGER,
        references: { model: "company_information", key: "id" },
        onDelete: "CASCADE",
      },
      coaId: {
        type: Sequelize.INTEGER,
        references: { model: "chart_of_account", key: "id" },
        onDelete: "SET NULL",
        allowNull: true,
      },
      vendorId: {
        type: Sequelize.INTEGER,
        references: { model: "vendor", key: "id" },
        onDelete: "SET NULL",
        allowNull: true,
      },
      name: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      category: {
        type: Sequelize.STRING,
      },
      sku: {
        type: Sequelize.STRING,
      },
      unit: {
        type: Sequelize.STRING,
        defaultValue: "pcs",
      },
      description: {
        type: Sequelize.TEXT,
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

    // 2. Inventory Stocks (Physical Units)
    await queryInterface.createTable("inventory_stocks", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      itemId: {
        type: Sequelize.INTEGER,
        references: { model: "inventory_items", key: "id" },
        onDelete: "CASCADE",
      },
      companyId: {
        type: Sequelize.INTEGER,
        references: { model: "company_information", key: "id" },
        onDelete: "CASCADE",
      },
      ownerId: {
        type: Sequelize.INTEGER,
        references: { model: "users", key: "id" },
        onDelete: "SET NULL",
        allowNull: true,
        comment:
          "Null means Main Warehouse, else points to Technicians User ID",
      },
      memberId: {
        type: Sequelize.INTEGER,
        references: { model: "member", key: "id" },
        onDelete: "SET NULL",
        allowNull: true,
        comment: "If status is deployed, this points to the customer",
      },
      serialNumber: {
        type: Sequelize.STRING,
      },
      macAddress: {
        type: Sequelize.STRING,
      },
      condition: {
        type: Sequelize.ENUM("new", "used", "broken"),
        defaultValue: "new",
      },
      status: {
        type: Sequelize.ENUM("ready", "deployed", "maintenance", "lost"),
        defaultValue: "ready",
      },
      quantity: {
        type: Sequelize.DECIMAL(10, 2),
        defaultValue: 1.0,
        allowNull: false,
      },
      buyPrice: {
        type: Sequelize.DECIMAL(15, 2),
        defaultValue: 0,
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

    // 3. Inventory Mutations (History)
    await queryInterface.createTable("inventory_mutations", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      companyId: {
        type: Sequelize.INTEGER,
        references: { model: "company_information", key: "id" },
        onDelete: "CASCADE",
      },
      itemId: {
        type: Sequelize.INTEGER,
        references: { model: "inventory_items", key: "id" },
        onDelete: "CASCADE",
      },
      stockId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "inventory_stocks", key: "id" },
        onDelete: "CASCADE",
      },
      batchId: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      fromOwnerId: {
        type: Sequelize.INTEGER,
        references: { model: "users", key: "id" },
        onDelete: "SET NULL",
        allowNull: true,
      },
      toOwnerId: {
        type: Sequelize.INTEGER,
        references: { model: "users", key: "id" },
        onDelete: "SET NULL",
        allowNull: true,
      },
      type: {
        type: Sequelize.ENUM(
          "purchase",
          "transfer",
          "deploy",
          "return",
          "adjustment",
        ),
        allowNull: false,
      },
      description: {
        type: Sequelize.STRING,
      },
      quantity: {
        type: Sequelize.DECIMAL(10, 2),
        defaultValue: 1.0,
        allowNull: false,
      },
      totalCost: {
        type: Sequelize.DECIMAL(15, 2),
        defaultValue: 0,
      },
      journalVoucherId: {
        type: Sequelize.INTEGER,
        references: { model: "journal_voucher", key: "id" },
        onDelete: "SET NULL",
        allowNull: true,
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

    // Add Indexes for performance
    await queryInterface.addIndex("inventory_stocks", ["serialNumber"]);
    await queryInterface.addIndex("inventory_stocks", ["macAddress"]);
    await queryInterface.addIndex("inventory_stocks", ["status"]);
    await queryInterface.addIndex("inventory_stocks", ["companyId"]);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("inventory_mutations");
    await queryInterface.dropTable("inventory_stocks");
    await queryInterface.dropTable("inventory_items");
  },
};
