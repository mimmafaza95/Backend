'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    // 1. Add IMAP columns to vendor_smtp
    await queryInterface.addColumn('vendor_smtp', 'imapHost', {
      type: Sequelize.STRING,
      allowNull: true,
      after: 'host'
    });
    await queryInterface.addColumn('vendor_smtp', 'imapPort', {
      type: Sequelize.STRING,
      allowNull: true,
      after: 'port'
    });
    await queryInterface.addColumn('vendor_smtp', 'imapSecurity', {
      type: Sequelize.STRING,
      allowNull: true,
      after: 'security'
    });
    await queryInterface.addColumn('vendor_smtp', 'isMutationActive', {
      type: Sequelize.BOOLEAN,
      defaultValue: false,
      after: 'isDefault'
    });

    // 2. Create bank_mutations table
    await queryInterface.createTable('bank_mutations', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      bankName: {
        type: Sequelize.STRING,
        allowNull: false
      },
      accountNumber: {
        type: Sequelize.STRING,
        allowNull: true
      },
      mutationDate: {
        type: Sequelize.DATE,
        allowNull: false
      },
      amount: {
        type: Sequelize.FLOAT,
        allowNull: false
      },
      type: {
        type: Sequelize.ENUM('CR', 'DB'),
        defaultValue: 'CR'
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: true
      },
      senderName: {
        type: Sequelize.STRING,
        allowNull: true
      },
      reference: {
        type: Sequelize.STRING,
        allowNull: true,
        unique: true
      },
      isMatched: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
      },
      historyPaymentId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'history_payment',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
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

    // Add indexes
    await queryInterface.addIndex('bank_mutations', ['userId']);
    await queryInterface.addIndex('bank_mutations', ['reference']);
    await queryInterface.addIndex('bank_mutations', ['mutationDate']);
  },

  async down (queryInterface, Sequelize) {
    try { await queryInterface.dropTable('bank_mutations'); } catch (e) {}
    try { await queryInterface.removeColumn('vendor_smtp', 'imapHost'); } catch (e) {}
    try { await queryInterface.removeColumn('vendor_smtp', 'imapPort'); } catch (e) {}
    try { await queryInterface.removeColumn('vendor_smtp', 'imapSecurity'); } catch (e) {}
    try { await queryInterface.removeColumn('vendor_smtp', 'isMutationActive'); } catch (e) {}
  }
};
