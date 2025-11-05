const dotenv = require('dotenv');
dotenv.config();

module.exports = {
    dialect: 'mysql',
    host: process.env.DATABASE_HOST,
    username: process.env.DATABASE_USERNAME,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE_NAME,
    port: process.env.DATABASE_PORT,
    define: {
        timestamps: true,
        underscored: true
    }
}