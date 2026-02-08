"use strict";

const { v4: uuidv4 } = require("uuid");

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.bulkInsert("snmp_oids", [
      // =====================
      // EPON OLT (NMS-EPON-OLT-PON) - V-SOL, C-Data, HIOSO
      // =====================
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "cpuUsage",
        oid: "1.3.6.1.4.1.11606.10.2.20.1.1.2.1",
        isTable: false,
        description: "CPU Usage percentage for EPON OLT",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "memoryUsage",
        oid: "1.3.6.1.4.1.11606.10.2.20.1.1.3.1",
        isTable: false,
        description: "Memory Usage percentage for EPON OLT",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "onuOnlineNum",
        oid: "1.3.6.1.4.1.11606.10.101.6.1.1.21",
        isTable: true,
        description: "Number of online ONUs per PON port",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "onuOfflineNum",
        oid: "1.3.6.1.4.1.11606.10.101.6.1.1.22",
        isTable: true,
        description: "Number of offline ONUs per PON port",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "ponTemperature",
        oid: "1.3.6.1.4.1.11606.10.101.6.1.1.2",
        isTable: true,
        description: "PON Port SFP Temperature (0.1 C)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "ponTxPower",
        oid: "1.3.6.1.4.1.11606.10.101.6.1.1.4",
        isTable: true,
        description: "PON Port SFP TX Power (0.1 dBm)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },

      // =====================
      // ZTE OLT (C300 / C320)
      // =====================
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "cpuUsage",
        oid: "1.3.6.1.4.1.3902.1012.3.1.3.1.25.1.0",
        isTable: false,
        description: "ZTE OLT CPU Usage",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "onuRegistrationStatus",
        oid: "1.3.6.1.4.1.3902.1012.3.28.1.1.5",
        isTable: true,
        description: "ZTE ONU Registration Status (Online/Offline)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },

      // =====================
      // HUAWEI OLT
      // =====================
      {
        id: uuidv4(),
        vendor: "huawei",
        deviceType: "olt",
        metric: "cpuUsage",
        oid: "1.3.6.1.4.1.2011.6.3.1.1.0",
        isTable: false,
        description: "Huawei OLT CPU Usage",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "huawei",
        deviceType: "olt",
        metric: "onuOnlineStatus",
        oid: "1.3.6.1.4.1.2011.6.128.1.1.2.62.1.22",
        isTable: true,
        description: "Huawei ONU Online Status (1:online, 2:offline)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },

      // =====================
      // GENERIC HIGH CAPACITY (64-BIT) TRAFFIC
      // =====================
      {
        id: uuidv4(),
        vendor: "generic",
        deviceType: "all",
        metric: "ifHCInOctets",
        oid: "1.3.6.1.2.1.31.1.1.1.6",
        isTable: true,
        description: "Interface Inbound Traffic (64-bit HC)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "generic",
        deviceType: "all",
        metric: "ifHCOutOctets",
        oid: "1.3.6.1.2.1.31.1.1.1.10",
        isTable: true,
        description: "Interface Outbound Traffic (64-bit HC)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "generic",
        deviceType: "all",
        metric: "ifAlias",
        oid: "1.3.6.1.2.1.31.1.1.1.18",
        isTable: true,
        description: "Interface Alias (Description)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
  },

  async down(queryInterface) {
    // We don't want to delete all OIDs, just the ones we added if possible
    // But for a seeder, usually simple delete is fine or keep it.
  },
};
