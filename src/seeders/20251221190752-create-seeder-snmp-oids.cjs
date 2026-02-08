"use strict";

const { v4: uuidv4 } = require("uuid");

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.bulkInsert("snmp_oids", [
      // =====================
      // INTERFACE TRAFFIC (RFC IF-MIB)
      // =====================
      {
        id: uuidv4(),
        vendor: "generic",
        deviceType: "all",
        metric: "ifInOctets",
        oid: ".1.3.6.1.2.1.2.2.1.10",
        isTable: true,
        description: "Incoming octets on interface",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "generic",
        deviceType: "all",
        metric: "ifOutOctets",
        oid: ".1.3.6.1.2.1.2.2.1.16",
        isTable: true,
        description: "Outgoing octets on interface",
        createdAt: new Date(),
        updatedAt: new Date(),
      },

      // =====================
      // INTERFACE STATUS
      // =====================
      {
        id: uuidv4(),
        vendor: "generic",
        deviceType: "all",
        metric: "ifAdminStatus",
        oid: ".1.3.6.1.2.1.2.2.1.7",
        isTable: true,
        description: "Administrative status of interface",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "generic",
        deviceType: "all",
        metric: "ifOperStatus",
        oid: ".1.3.6.1.2.1.2.2.1.8",
        isTable: true,
        description: "Operational status of interface",
        createdAt: new Date(),
        updatedAt: new Date(),
      },

      // =====================
      // DEVICE METRICS (MIKROTIK)
      // =====================
      {
        id: uuidv4(),
        vendor: "mikrotik",
        deviceType: "all",
        metric: "cpuUsage",
        oid: ".1.3.6.1.4.1.14988.1.1.3.10.0",
        isTable: false,
        description: "CPU usage percentage",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "mikrotik",
        deviceType: "all",
        metric: "memoryUsed",
        oid: ".1.3.6.1.4.1.14988.1.1.4.2.0",
        isTable: false,
        description: "Used memory",
        createdAt: new Date(),
        updatedAt: new Date(),
      },

      // =====================
      // GENERIC DEVICE METRIC
      // =====================
      {
        id: uuidv4(),
        vendor: "generic",
        deviceType: "all",
        metric: "uptime",
        oid: ".1.3.6.1.2.1.1.3.0",
        isTable: false,
        description: "System uptime",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete("snmp_oids", null, {});
  },
};
