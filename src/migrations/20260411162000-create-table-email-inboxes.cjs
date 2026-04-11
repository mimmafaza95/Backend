'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('email_inboxes', {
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
      smtpId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'vendor_smtp',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      uid: {
        type: Sequelize.INTEGER,
        allowNull: false,
        comment: 'IMAP UID of the email'
      },
      fromEmail: {
        type: Sequelize.STRING,
        allowNull: true
      },
      subject: {
        type: Sequelize.TEXT,
        allowNull: true
      },
      body: {
        type: Sequelize.TEXT('long'),
        allowNull: true
      },
      emailDate: {
        type: Sequelize.DATE,
        allowNull: true,
        comment: 'Original date of the email'
      },
      isRead: {
        type: Sequelize.BOOLEAN,
        defaultValue: false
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

    // Indexes
    await queryInterface.addIndex('email_inboxes', ['userId']);
    await queryInterface.addIndex('email_inboxes', ['smtpId']);
    await queryInterface.addIndex('email_inboxes', ['emailDate']);
    // Unique constraint: same email account + same IMAP UID = same email
    await queryInterface.addIndex('email_inboxes', ['smtpId', 'uid'], {
      unique: true,
      name: 'email_inboxes_smtp_uid_unique'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('email_inboxes');
  }
};
