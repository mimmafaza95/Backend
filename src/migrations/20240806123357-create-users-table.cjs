module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('users',
      {
        id: {
          allowNull: false,
          type: Sequelize.INTEGER,
          autoIncrement: true,
          primaryKey: true
        },
        name: {
          type: Sequelize.STRING,
          allowNull: true,
        },
        email: {
          type: Sequelize.STRING,
          unique: true
        },
        password: {
          type: Sequelize.STRING,
          allowNull: true
        },
        verifiedAt: {
          type: Sequelize.DATE,
          allowNull: true
        },
        verifyToken: {
          type: Sequelize.TEXT('long'),
          allowNull: true
        },
        accessToken: {
          type: Sequelize.TEXT('long'),
          allowNull: true
        },
        resetToken: {
          type: Sequelize.TEXT('long'),
          allowNull: true
        },
        imageProfile: {
          type: Sequelize.TEXT('long'),
          allowNull: true
        },
        roleName : {
          type: Sequelize.STRING,
          allowNull: true
        },
        role: {
          type: Sequelize.STRING,
          allowNull: false
        },
        userId: {
          type: Sequelize.INTEGER,
          references: {
            key: 'id',
            model: 'users'
          },
          onDelete : "CASCADE",
          onUpdate : "CASCADE"
        },
        createdAt: {
          allowNull: false,
          type: Sequelize.DATE
        },
        updatedAt: {
          allowNull: false,
          type: Sequelize.DATE
        }
      }
    );
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('users');
  }
};
