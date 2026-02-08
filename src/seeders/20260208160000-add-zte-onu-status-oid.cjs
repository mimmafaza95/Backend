"use strict";

const { v4: uuidv4 } = require("uuid");

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.bulkInsert("snmp_oids", [
      {
        id: uuidv4(),
        vendor: "zte",
        deviceType: "olt",
        metric: "onuRegistrationStatus",
        oid: "1.3.6.1.4.1.3902.1012.3.28.2.1.4",
        isTable: true,
        description: "ZTE ONU Registration Status (1=logging, 2=working...)",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete(
      "snmp_oids",
      { metric: "onuRegistrationStatus", vendor: "zte" },
      {},
    );
  },
};
