'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('tax_masters', {
      id: {
        type: Sequelize.BIGINT,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },

      description: {
        type: Sequelize.STRING(150),
        allowNull: false
      },

      /**
       * ===== PPN =====
       */
      percentage: {
        type: Sequelize.DECIMAL(6, 3),
        allowNull: false,
        comment: 'PPN percentage'
      },

      /**
       * ===== BHP & USO =====
       * Ditanggung perusahaan
       */
      isBhpUso: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Enable BHP and/or USO'
      },

      bhpPercentage: {
        type: Sequelize.DECIMAL(6, 3),
        allowNull: true,
        comment: 'BHP percentage (company expense)'
      },

      usoPercentage: {
        type: Sequelize.DECIMAL(6, 3),
        allowNull: true,
        comment: 'USO percentage (company expense)'
      },

      showBhpUso: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Show BHP & USO in invoice'
      },

      isActive: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },

      /**
       * ===== Multi Company =====
       */
      companyInformationId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'company_information',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },

      /**
       * ===== Timestamps =====
       */
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn('NOW')
      },

      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.fn('NOW')
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('tax_masters');
  }
};
