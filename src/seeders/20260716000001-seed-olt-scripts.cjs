"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const companies = await queryInterface.sequelize.query(
      "SELECT id FROM company_information LIMIT 1",
    );
    const companyId = companies[0]?.[0]?.id;
    if (!companyId) return;

    await queryInterface.bulkInsert("olt_scripts", [
      {
        name: "Cek Semua ONU",
        command: "show gpon onu state all",
        vendor: "zte",
        description: "Menampilkan status semua ONU",
        companyInformationId: companyId,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        name: "Cek ONU Optik",
        command: "show gpon onu optical-info all",
        vendor: "zte",
        description: "Rx Power & jarak semua ONU",
        companyInformationId: companyId,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        name: "Cek CPU & Memory",
        command: "show cpu",
        vendor: "zte",
        description: "Penggunaan CPU OLT",
        companyInformationId: companyId,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        name: "Cek Suhu & Fan",
        command: "show environment",
        vendor: "zte",
        description: "Temperature dan fan status",
        companyInformationId: companyId,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete("olt_scripts", null, {});
  },
};
