import db from "../config/database.js";
import { DataTypes } from "sequelize";
import VendorSubscription from "./VendorSubscription.js";
import Users from "./Users.js";

const BussinessHistoryPayment = db.define('bussiness_history_payment', {
    title: {
        type: DataTypes.STRING,
        allowNull: true
    },
    invoiceId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    amount: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    paymentId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    paymentType: {
        type: DataTypes.STRING,
        allowNull: true
    },
    paymentUrl: {
        type: DataTypes.STRING,
        allowNull: true
    },
    payload: {
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
    status: {
        type: DataTypes.STRING,
        defaultValue: 'PENDING'
    },
    paymentMethod: {
        type: DataTypes.STRING,
        allowNull: true
    },
    vendorSubcriptionId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    confirmSent: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
}, {
    freezeTableName: true
});

BussinessHistoryPayment.belongsTo(VendorSubscription, { onDelete: 'CASCADE' });
VendorSubscription.hasMany(BussinessHistoryPayment);

BussinessHistoryPayment.belongsTo(Users, { onDelete: 'CASCADE' });
Users.hasOne(BussinessHistoryPayment);

export default BussinessHistoryPayment;
