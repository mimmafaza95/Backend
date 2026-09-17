"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("company_setting", {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        unique: true,
        references: {
          model: "company_information",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      // Tagihan
      billingDate: {
        type: Sequelize.INTEGER,
        defaultValue: 15,
      },
      billingType: {
        type: Sequelize.STRING,
        defaultValue: "fixed",
      },
      dueDateInterval: {
        type: Sequelize.INTEGER,
        defaultValue: 5,
      },
      isolirInterval: {
        type: Sequelize.INTEGER,
        defaultValue: 3,
      },
      createInvoice: {
        type: Sequelize.BOOLEAN,
        defaultValue: true,
      },
      uniqueCodes: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      autoSuspend: {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
      },
      // Pajak & Diskon
      taxable: {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
      },
      inclusiveTax: {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
      },
      taxMasterId: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      discountMasterId: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      // Instalasi / Langganan
      installationFee: {
        type: Sequelize.INTEGER,
        defaultValue: 0,
      },
      coaAccountId: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      inventoryItemId: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      inventoryStockId: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      // Dokumen meta
      nik: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      customerType: {
        type: Sequelize.STRING,
        defaultValue: "bisnis",
      },
      registeredDate: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      installationDate: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      imageHome: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
      },
    });

    await queryInterface.createTable("company_attachment", {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "company_information",
          key: "id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      imagePath: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      },
      previewPath: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
      },
      fileName: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      fileSize: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      previewDocumentType: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
      },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("company_attachment");
    await queryInterface.dropTable("company_setting");
  },
};
