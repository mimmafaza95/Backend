'use strict';

const { default: Users } = require('../models/Users');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
      const vendors = await Users.findAll({
        where : {
          role : 'vendor'
        },
        raw: true,
        nest: true
      })
      let dataCreate = vendors.map(item => {
        return  {
          vendorCode : Math.floor(Math.random() * 9000000000) + 1000000000,
          name : item.name,
          email : item.email,
          status : 1,
          userId : item.id,
          vendorType : 'hotspot'
        }
      })
      await queryInterface.bulkInsert('vendor', dataCreate, {});
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.bulkDelete('vendor', null, {});
  }
};
