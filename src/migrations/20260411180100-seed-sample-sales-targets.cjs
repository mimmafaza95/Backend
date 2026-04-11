'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-indexed
    const currentQuarter = Math.floor(currentMonth / 3);

    // Get sales user ID (adjust if needed)
    const [salesUsers] = await queryInterface.sequelize.query(
      `SELECT id FROM users WHERE role = 'sales' LIMIT 1`
    );

    if (salesUsers.length === 0) {
      console.log('⚠️  No sales user found. Please create a sales user first.');
      return;
    }

    const salesId = salesUsers[0].id;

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
        revenueTarget: 50000000,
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
        revenueTarget: 150000000,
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
      console.log(`   Monthly: ${targets[0].revenueTarget} (${monthStart.toISOString()} - ${monthEnd.toISOString()})`);
      console.log(`   Quarterly: ${targets[1].revenueTarget} (${quarterStart.toISOString()} - ${quarterEnd.toISOString()})`);
    } else {
      console.log(`⚠️  Targets already exist for sales ID: ${salesId}`);
    }
  },

  async down(queryInterface, Sequelize) {
    // Don't delete in rollback - let admin manage targets
    console.log('ℹ️  Rollback does not delete targets. Use API to delete if needed.');
  }
};
