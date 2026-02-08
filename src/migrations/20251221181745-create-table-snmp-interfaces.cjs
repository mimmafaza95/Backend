"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("snmp_interfaces", {
      id: {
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

      ifIndex: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },

      name: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },

      description: {
        type: Sequelize.STRING(150),
        allowNull: true,
      },

      type: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },

      speed: {
        type: Sequelize.BIGINT,
        allowNull: true,
      },

      isUplink: {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
      },

      isMonitoring: {
        type: Sequelize.BOOLEAN,
        defaultValue: true,
      },

      lastStatus: {
        type: Sequelize.ENUM("up", "down"),
        allowNull: true,
      },

      adminStatus: {
        type: Sequelize.ENUM("up", "down"),
        allowNull: true,
      },

      operStatus: {
        type: Sequelize.ENUM("up", "down"),
        allowNull: true,
      },

      lastSeenAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },

      lastChangeAt: {
        type: Sequelize.DATE,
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

    await queryInterface.addIndex("snmp_interfaces", ["isMonitoring"]);
    await queryInterface.addIndex("snmp_interfaces", ["isUplink"]);
    await queryInterface.addIndex("snmp_interfaces", ["lastStatus"]);

    await queryInterface.addIndex("snmp_interfaces", ["deviceId", "ifIndex"], {
      unique: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("snmp_interfaces");
  },
};
