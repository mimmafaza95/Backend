"use strict";

const { v4: uuidv4 } = require("uuid");

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.bulkInsert("snmp_oids", [
      // =====================
      // EPON OLT HEALTH (CHASSIS)
      // =====================
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "chassisTemp",
        oid: "1.3.6.1.4.1.11606.10.2.2.1",
        isTable: false,
        description: "Chassis Temperature (0.1 C)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "fanStatus",
        oid: "1.3.6.1.4.1.11606.10.2.4.1",
        isTable: false,
        description: "Fan Status (1:normal, 2:stop)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "powerStatus",
        oid: "1.3.6.1.4.1.11606.10.2.1.1.2",
        isTable: true,
        description: "Power Supply Status (1:active, 2:fail)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },

      // =====================
      // EPON OLT DEEP PORT MONITORING
      // =====================
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "ponRxPower",
        oid: "1.3.6.1.4.1.11606.10.101.6.1.1.5",
        isTable: true,
        description: "PON Port RX Power from ONUs (0.1 dBm)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "epon",
        deviceType: "olt",
        metric: "onuLastOfflineReason",
        oid: "1.3.6.1.4.1.11606.10.101.6.1.1.25",
        isTable: true,
        description: "Reason for last ONU offline",
        createdAt: new Date(),
        updatedAt: new Date(),
      },

      // =====================
      // ZTE OLT DEEP DATA
      // =====================
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "ponTemperature",
        oid: "1.3.6.1.4.1.3902.1012.3.1.3.1.14",
        isTable: true,
        description: "ZTE PON Module Temperature",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "onuRxPower",
        oid: "1.3.6.1.4.1.3902.1012.3.28.2.1.5",
        isTable: true,
        description: "ZTE ONU RX Power (Redaman)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },

      // =====================
      // HUAWEI OLT DEEP DATA
      // =====================
      {
        id: uuidv4(),
        vendor: "huawei",
        deviceType: "olt",
        metric: "ponTemperature",
        oid: "1.3.6.1.4.1.2011.6.128.1.1.2.51.1.1",
        isTable: true,
        description: "Huawei PON Module Temperature",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: uuidv4(),
        vendor: "huawei",
        deviceType: "olt",
        metric: "onuRxPower",
        oid: "1.3.6.1.4.1.2011.6.128.1.1.2.51.1.4",
        isTable: true,
        description: "Huawei ONU RX Optical Power",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
  },

  async down(queryInterface) {},
};
