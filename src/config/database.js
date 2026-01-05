import { Sequelize } from "sequelize";
import dotenv from "dotenv";

dotenv.config();

const host = process.env.DATABASE_HOST
const database = process.env.DATABASE_NAME
const username = process.env.DATABASE_USERNAME
const password = process.env.DATABASE_PASSWORD
const port = process.env.DATABASE_PORT ?? ''
 
const db = new Sequelize(database, username, password, {
    host: host,
    dialect: "mysql",
    port: port,
    dialectOptions: {
        charset: 'utf8mb4', // Menentukan charset untuk koneksi
    },
    define: {
        charset: 'utf8mb4',  // Charset default untuk semua model
        collate: 'utf8mb4_unicode_ci', // Collation default untuk semua model
    },
})

export default db; 