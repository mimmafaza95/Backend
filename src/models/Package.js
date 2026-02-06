import db from "../config/database.js";
import { DataTypes } from "sequelize";

const Package = db.define('package', {
    name: {
        type: DataTypes.STRING
    },
    slug: {
        type: DataTypes.STRING // free, standart , pro , business, enterprise
    },
    price: {
        type: DataTypes.FLOAT
    },
    termine: {
        type: DataTypes.STRING // bulan , tahun
    },
    maxCustomer: {
        type: DataTypes.INTEGER
    },
    maxRouter: {
        type: DataTypes.INTEGER
    },
    maxSmtp: {
        type: DataTypes.INTEGER
    },
    maxDevice: {
        type: DataTypes.INTEGER
    },
    accessRadius: {
        type: DataTypes.BOOLEAN
    },
    accessPushNotification: {
        type: DataTypes.BOOLEAN
    },
    autoSuspend : {
        type : DataTypes.BOOLEAN
    },
    paymentCustom : {
        type : DataTypes.BOOLEAN
    },
}, {
    freezeTableName: true
});


export default Package;