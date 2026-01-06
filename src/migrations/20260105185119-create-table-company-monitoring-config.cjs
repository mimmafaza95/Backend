'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('member_monitoring_config', {
      id: {
        type: Sequelize.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },

      companyInformationId : {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'company_information',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },

      isActive : {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue : false
      },

      isWhatsapp : {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue : false
      },

      isEmail : {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue : false
      },

      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn('NOW')
      },

      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn('NOW')
      },
    });

    await queryInterface.addIndex('member_monitoring_config', ['companyInformationId']);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('member_monitoring_config');
  }
};
