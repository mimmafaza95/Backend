import db from "../config/database.js";
import { DataTypes } from "sequelize";

const IspPackage = db.define('isp_package', {
    name: {
        type: DataTypes.STRING
    },
    slug: {
        type: DataTypes.STRING
    },
    price: {
        type: DataTypes.FLOAT
    },
    termine: {
        type: DataTypes.STRING
    },
    maxMitra: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    },
    maxPelanggan: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    },
    accessReport: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    accessExport: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    accessApi: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    prioritySupport: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    customBranding: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
}, {
    freezeTableName: true
});

export default IspPackage;
