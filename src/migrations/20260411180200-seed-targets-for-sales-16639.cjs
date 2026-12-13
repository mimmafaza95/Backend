'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-indexed
    const currentQuarter = Math.floor(currentMonth / 3);

    // Use the actual sales ID (Juang Dinar Maulana - 30550)
    const salesId = 30550;

    const [salesUsers] = await queryInterface.sequelize.query(
      `SELECT id FROM users WHERE id = ?`,
      { replacements: [salesId] }
    );
    if (salesUsers.length === 0) {
      console.log(`⚠️  User ${salesId} not found. Skipping sample sales targets.`);
      return;
    }

    // Current month dates
    const monthStart = new Date(currentYear, currentMonth, 1);
    const monthEnd = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59);

    // Current quarter dates
    const quarterStart = new Date(currentYear, currentQuarter * 3, 1);
    const quarterEnd = new Date(currentYear, currentQuarter * 3 + 3, 0, 23, 59, 59);

    const targets = [
      {
        id: require('crypto').randomUUID(),
        salesId: salesId,
        periodType: 'monthly',
        periodStart: monthStart,
        periodEnd: monthEnd,
        revenueTarget: 1000000,
        leadsTarget: 20,
        conversionTarget: 10,
        createdBy: salesId,
        createdAt: now,
        updatedAt: now
      },
      {
        id: require('crypto').randomUUID(),
        salesId: salesId,
        periodType: 'quarterly',
        periodStart: quarterStart,
        periodEnd: quarterEnd,
        revenueTarget: 3000000,
        leadsTarget: 60,
        conversionTarget: 30,
        createdBy: salesId,
        createdAt: now,
        updatedAt: now
      }
    ];

    // Check if targets already exist
    const [existing] = await queryInterface.sequelize.query(
      `SELECT COUNT(*) as count FROM sales_targets WHERE salesId = ?`,
      { replacements: [salesId] }
    );

    if (existing[0].count === 0) {
      await queryInterface.bulkInsert('sales_targets', targets);
      console.log(`✅ Created sample targets for sales ID: ${salesId}`);
      console.log(`   Monthly: Rp ${targets[0].revenueTarget.toLocaleString('id-ID')} (${monthStart.toISOString().split('T')[0]} - ${monthEnd.toISOString().split('T')[0]})`);
      console.log(`   Quarterly: Rp ${targets[1].revenueTarget.toLocaleString('id-ID')} (${quarterStart.toISOString().split('T')[0]} - ${quarterEnd.toISOString().split('T')[0]})`);
    } else {
      console.log(`⚠️  Targets already exist for sales ID: ${salesId}. Deleting old and creating new...`);
      await queryInterface.sequelize.query(
        `DELETE FROM sales_targets WHERE salesId = ?`,
        { replacements: [salesId] }
      );
      await queryInterface.bulkInsert('sales_targets', targets);
      console.log(`✅ Recreated targets for sales ID: ${salesId}`);
    }
  },

  async down(queryInterface, Sequelize) {
    console.log('ℹ️  Rollback does not delete targets. Use API to delete if needed.');
  }
};
