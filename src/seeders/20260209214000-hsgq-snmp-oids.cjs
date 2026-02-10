"use strict";

const { v4: uuidv4 } = require("uuid");

module.exports = {
  async up(queryInterface, Sequelize) {
    // Delete existing HSGQ OIDs first to avoid duplicates
    await queryInterface.bulkDelete("snmp_oids", { vendor: "hsgq" });

    await queryInterface.bulkInsert("snmp_oids", [
      // =====================
      // HSGQ OLT (G02ID / GPON - Enterprise ID 50224)
      // =====================
      {
        id: uuidv4(),
        vendor: "hsgq",
        deviceType: "olt",
        metric: "cpuUsage",
        oid: "1.3.6.1.4.1.50224.3.1.1.8.0",
        isTable: false,
        description: "HSGQ GPON OLT CPU Usage percentage",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "hsgq",
        deviceType: "olt",
        metric: "memoryUsage",
        oid: "1.3.6.1.4.1.50224.3.1.1.9.0",
        isTable: false,
        description: "HSGQ GPON OLT Memory Usage percentage",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "hsgq",
        deviceType: "olt",
        metric: "chassisTemp",
        oid: "1.3.6.1.4.1.50224.3.1.1.17.0",
        isTable: false,
        description: "HSGQ GPON OLT Chassis Temperature",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "hsgq",
        deviceType: "olt",
        metric: "onuSn",
        oid: "1.3.6.1.4.1.50224.3.12.2.1.15",
        isTable: true,
        description: "HSGQ GPON ONU Serial Number (Full)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "hsgq",
        deviceType: "olt",
        metric: "onuDescription",
        oid: "1.3.6.1.4.1.50224.3.12.2.1.2",
        isTable: true,
        description: "HSGQ GPON ONU Description/Customer Name",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "hsgq",
        deviceType: "olt",
        metric: "onuRegistrationStatus",
        oid: "1.3.6.1.4.1.50224.3.12.2.1.5",
        isTable: true,
        description: "HSGQ GPON ONU Status (1=Up, 2=Down)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "hsgq",
        deviceType: "olt",
        metric: "onuDistance",
        oid: "1.3.6.1.4.1.50224.3.12.2.1.10",
        isTable: true,
        description: "HSGQ GPON ONU Distance (if available)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete("snmp_oids", { vendor: "hsgq" });
  },
};
