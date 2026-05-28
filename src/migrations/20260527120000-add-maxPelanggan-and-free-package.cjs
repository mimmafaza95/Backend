'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('isp_package', 'maxPelanggan', {
      type: Sequelize.INTEGER,
      defaultValue: 0
    });

    await queryInterface.bulkInsert('isp_package', [
      {
        name: 'Gratis',
        slug: 'free',
        price: 0,
        termine: 'bulan',
        maxMitra: 3,
        maxPelanggan: 20,
        accessReport: false,
        accessExport: false,
        accessApi: false,
        prioritySupport: false,
        customBranding: false,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ]);

    await queryInterface.bulkUpdate('isp_package', { maxPelanggan: 0 }, { slug: ['starter', 'starter-yearly'] });
    await queryInterface.bulkUpdate('isp_package', { maxPelanggan: 0 }, { slug: ['professional', 'professional-yearly'] });
    await queryInterface.bulkUpdate('isp_package', { maxPelanggan: 0 }, { slug: ['enterprise', 'enterprise-yearly'] });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('isp_package', 'maxPelanggan');
    await queryInterface.bulkDelete('isp_package', { slug: 'free' });
  }
};
