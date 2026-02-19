'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('roles', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      name: {
        type: Sequelize.STRING,
        allowNull: false,
        validate: {
          notEmpty: {
            msg: 'Nama role wajib di isi'
          }
        }
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: true
      },
      permissions: {
        type: Sequelize.TEXT('long'),
        allowNull: true
      },
      companyId: {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'company_information'
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      createdBy: {
        type: Sequelize.INTEGER,
        references: {
          key: 'id',
          model: 'users'
        },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      isSystem: {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
        comment: 'Flag untuk system default roles (tidak bisa dihapus)'
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      deletedAt: {
        allowNull: true,
        type: Sequelize.DATE
      }
    });

    await queryInterface.addIndex('roles', ['companyId']);
    await queryInterface.addIndex('roles', ['createdBy']);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('roles');
  }
};
