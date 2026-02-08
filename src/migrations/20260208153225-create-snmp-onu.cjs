"use strict";
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("snmp_onus", {
      id: {
        allowNull: false,
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
      },
      deviceId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: {
          model: "snmp_devices",
          key: "id",
        },
        onDelete: "CASCADE",
      },
      onuIndex: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      onuSn: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      onuDescription: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      onuRegistrationStatus: {
        type: Sequelize.STRING,
        allowNull: true, // e.g. "working", "offline" for ZTE
      },
      onuRxPower: {
        type: Sequelize.STRING,
        allowNull: true, // e.g. "-2520" for ZTE
      },
      onuDistance: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      lastSeenAt: {
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn("NOW"),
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

    // Add unique constraint per device + onuIndex
    await queryInterface.addIndex("snmp_onus", ["deviceId", "onuIndex"], {
      unique: true,
      name: "unique_onu_per_device_idx",
    });
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("snmp_onus");
  },
};
