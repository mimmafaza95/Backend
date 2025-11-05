'use strict';

const { default: Users } = require('../models/Users');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    const Members = await Users.findAll({
      where : {
        role : 'member'
      },
      raw: true,
      nest: true
    });

    let dataMember = Members.map(item => {
        return {
          name : item.name,
          email : item.email,
          customerCode : Math.floor(Math.random() * 9000000000) + 1000000000,
          userId : item.id,
          vendorId : 1,
          whatsappNo : '62895626930305',
          isolir : false,
        }
    })

     await queryInterface.bulkInsert('People', dataMember, {});
    
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.bulkDelete('People', null, {});
  }
};
