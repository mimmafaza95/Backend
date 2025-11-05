'use strict';
const bcrypt = require('bcryptjs')

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const salt = await bcrypt.genSalt();
    const hasPassword = await bcrypt.hash('password', salt);
    await queryInterface.bulkInsert('users', [
      {
        name: 'Admin Keren',
        email: 'admin@gmail.com',
        verifiedAt: new Date(),
        password: hasPassword,
        role: 'admin',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        name: 'Users Keren',
        email: 'member@gmail.com',
        verifiedAt: new Date(),
        password: hasPassword,
        role: 'member',
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        name: 'Vendor Keren',
        email: 'vendor@gmail.com',
        verifiedAt: new Date(),
        password: hasPassword,
        role: 'vendor',
        createdAt: new Date(),
        updatedAt: new Date()
      },
    ], {});
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete('users', null, {});
  }
};
