'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('sales_targets', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
        allowNull: false
      },
      salesId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        comment: 'ID Sales (Users) yang punya target',
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      periodType: {
        type: Sequelize.ENUM('monthly', 'quarterly'),
        allowNull: false,
        comment: 'Jenis periode: monthly atau quarterly'
      },
      periodStart: {
        type: Sequelize.DATE,
        allowNull: false,
        comment: 'Tanggal mulai periode'
      },
      periodEnd: {
        type: Sequelize.DATE,
        allowNull: false,
        comment: 'Tanggal akhir periode'
      },
      revenueTarget: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0,
        comment: 'Target revenue/penjualan'
      },
      leadsTarget: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: 'Target jumlah leads'
      },
      conversionTarget: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
        comment: 'Target jumlah konversi/deal'
      },
      createdBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
        comment: 'User yang membuat target'
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });

    // Create indexes
    await queryInterface.addIndex('sales_targets', ['salesId']);
    await queryInterface.addIndex('sales_targets', ['periodType', 'periodStart', 'periodEnd']);
    await queryInterface.addIndex('sales_targets', ['salesId', 'periodType', 'periodStart'], {
      unique: true,
      name: 'unique_sales_period'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('sales_targets');
    
    // Drop enum type
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_sales_targets_periodType";');
  }
};
