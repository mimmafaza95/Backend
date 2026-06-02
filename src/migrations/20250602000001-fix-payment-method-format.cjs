'use strict';
/** @type {import('sequelize-cli').Migration} */
const tables = ['history_payment', 'bussiness_history_payment'];

module.exports = {
  async up(queryInterface, Sequelize) {
    const banks = ['BRI', 'BCA', 'BNI', 'MANDIRI', 'DANA', 'CIMB', 'SEABANK'];
    for (const table of tables) {
      for (const bank of banks) {
        await queryInterface.sequelize.query(
          `UPDATE ${table} SET paymentMethod = 'MANUAL_${bank}' WHERE paymentMethod = '${bank}_MANUAL'`
        );
      }
    }
  },

  async down(queryInterface, Sequelize) {
    const banks = ['BRI', 'BCA', 'BNI', 'MANDIRI', 'DANA', 'CIMB', 'SEABANK'];
    for (const table of tables) {
      for (const bank of banks) {
        await queryInterface.sequelize.query(
          `UPDATE ${table} SET paymentMethod = '${bank}_MANUAL' WHERE paymentMethod = 'MANUAL_${bank}'`
        );
      }
    }
  }
};
