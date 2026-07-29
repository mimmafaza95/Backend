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
    timezone: '+07:00', // WIB
    dialectOptions: {
        charset: 'utf8mb4',
        connectTimeout: 60000
    },
    pool: {
        max: 20,
        min: 2,
        acquire: 30000,
        idle: 10000,
        evict: 1000
    },
    retry: {
        max: 3,
        match: [
            /Deadlock/i,
            /ER_LOCK_DEADLOCK/,
            /ER_LOCK_WAIT_TIMEOUT/,
            1213,
            1205,
        ],
        backoffBase: 1000,
        backoffExponent: 1.5,
    },
    define: {
        charset: 'utf8mb4',
        collate: 'utf8mb4_unicode_ci',
    },
    logging: false
});

export default db; 