'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('member', 'odpPort', {
      type: Sequelize.INTEGER,
      allowNull: true,
      comment: "Nomor port pada ODP",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('member', 'odpPort');
  }
};
