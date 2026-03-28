'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    /**
     * Menambahkan kolom snmpDeviceId ke tabel vendor_odp
     * agar ODC/ODP bisa terhubung ke OLT
     */
    await queryInterface.addColumn('vendor_odp', 'snmpDeviceId', {
      type: Sequelize.UUID,
      allowNull: true,
      references: {
        model: 'snmp_devices', // Perbaikan: Nama tabel adalah snmp_devices (jamak)
        key: 'id'
      },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL'
    });
  },

  async down (queryInterface, Sequelize) {
    /**
     * Rollback: Menghapus kolom snmpDeviceId
     */
    await queryInterface.removeColumn('vendor_odp', 'snmpDeviceId');
  }
};
