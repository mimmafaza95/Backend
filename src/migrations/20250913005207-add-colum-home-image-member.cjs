'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('member', 'imageHome', {
      type: Sequelize.TEXT('long'),
      allowNull: true,
    });
    await queryInterface.addColumn('member', 'registrationDate', {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.addColumn('member', 'nik', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn('member', 'latitude', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn('member', 'longitude', {
      type: Sequelize.STRING,
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('imageHome', 'member');
    await queryInterface.removeColumn('registrationDate', 'member');
    await queryInterface.removeColumn('nik', 'member');
    await queryInterface.removeColumn('latitude', 'member');
    await queryInterface.removeColumn('longitude', 'member');
  }
};
