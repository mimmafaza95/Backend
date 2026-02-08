"use strict";

const { v4: uuidv4 } = require("uuid");

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.bulkInsert("snmp_oids", [
      // =====================
      // ZTE OLT C300/C320 ADDITIONAL METRICS
      // =====================
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "memoryUsage",
        oid: "1.3.6.1.4.1.3902.1012.3.1.3.1.1.1.11.1",
        isTable: false,
        description: "ZTE OLT Memory Usage (%)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "chassisTemp",
        oid: "1.3.6.1.4.1.3902.1015.2.1.3.2.1",
        isTable: false,
        description: "ZTE OLT Chassis Temperature",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "fanStatus",
        oid: "1.3.6.1.4.1.3902.1015.2.1.1.2.1.5.1",
        isTable: false,
        description: "ZTE OLT Fan Status",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      // ONU Related (as metrics for discovery or deep polling)
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "onuSn",
        oid: "1.3.6.1.4.1.3902.1012.3.28.1.1.2",
        isTable: true,
        description: "ZTE ONU Serial Number",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "onuDescription",
        oid: "1.3.6.1.4.1.3902.1012.3.28.1.1.3",
        isTable: true,
        description: "ZTE ONU Description",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "onuRxPower",
        oid: "1.3.6.1.4.1.3902.1012.3.28.2.1.1.5",
        isTable: true,
        description: "ZTE ONU RX Power (0.01 dBm)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "onuDistance",
        oid: "1.3.6.1.4.1.3902.1012.3.28.1.1.34",
        isTable: true,
        description: "ZTE ONU Distance (meters)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete("snmp_oids", { vendor: "zte" }, {});
  },
};
