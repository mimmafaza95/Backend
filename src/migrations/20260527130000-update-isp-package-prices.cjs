'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.bulkUpdate('isp_package',
      { price: 459000 },
      { slug: 'professional' }
    );
    await queryInterface.bulkUpdate('isp_package',
      { price: 5050000 },
      { slug: 'professional-yearly' }
    );
    await queryInterface.bulkUpdate('isp_package',
      { price: 859000 },
      { slug: 'enterprise' }
    );
    await queryInterface.bulkUpdate('isp_package',
      { price: 9449000 },
      { slug: 'enterprise-yearly' }
    );
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkUpdate('isp_package',
      { price: 349000 },
      { slug: 'professional' }
    );
    await queryInterface.bulkUpdate('isp_package',
      { price: 3490000 },
      { slug: 'professional-yearly' }
    );
    await queryInterface.bulkUpdate('isp_package',
      { price: 699000 },
      { slug: 'enterprise' }
    );
    await queryInterface.bulkUpdate('isp_package',
      { price: 6990000 },
      { slug: 'enterprise-yearly' }
    );
  }
};
