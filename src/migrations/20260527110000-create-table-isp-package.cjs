'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('isp_package', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      name: {
        type: Sequelize.STRING
      },
      slug: {
        type: Sequelize.STRING
      },
      price: {
        type: Sequelize.FLOAT
      },
      termine: {
        type: Sequelize.STRING
      },
      maxMitra: {
        type: Sequelize.INTEGER,
        defaultValue: 0
      },
      accessReport: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      accessExport: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      accessApi: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      prioritySupport: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      customBranding: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });

    await queryInterface.bulkInsert('isp_package', [
      {
        name: 'Starter',
        slug: 'starter',
        price: 149000,
        termine: 'bulan',
        maxMitra: 10,
        accessReport: true,
        accessExport: false,
        accessApi: false,
        prioritySupport: false,
        customBranding: false,
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        name: 'Professional',
        slug: 'professional',
        price: 349000,
        termine: 'bulan',
        maxMitra: 50,
        accessReport: true,
        accessExport: true,
        accessApi: false,
        prioritySupport: false,
        customBranding: false,
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        name: 'Enterprise',
        slug: 'enterprise',
        price: 699000,
        termine: 'bulan',
        maxMitra: 0,
        accessReport: true,
        accessExport: true,
        accessApi: true,
        prioritySupport: true,
        customBranding: true,
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        name: 'Starter (Tahunan)',
        slug: 'starter-yearly',
        price: 1490000,
        termine: 'tahun',
        maxMitra: 10,
        accessReport: true,
        accessExport: false,
        accessApi: false,
        prioritySupport: false,
        customBranding: false,
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        name: 'Professional (Tahunan)',
        slug: 'professional-yearly',
        price: 3490000,
        termine: 'tahun',
        maxMitra: 50,
        accessReport: true,
        accessExport: true,
        accessApi: false,
        prioritySupport: false,
        customBranding: false,
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        name: 'Enterprise (Tahunan)',
        slug: 'enterprise-yearly',
        price: 6990000,
        termine: 'tahun',
        maxMitra: 0,
        accessReport: true,
        accessExport: true,
        accessApi: true,
        prioritySupport: true,
        customBranding: true,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ]);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('isp_package');
  }
};
