import db from "../config/database.js";
import { DataTypes } from "sequelize";
import HistoryPayment from "./HistoryPayment.js";
import TaxModule from "./TaxModule.js";

const HistoryPaymentDetail = db.define('history_payment_detail', {
    title: {
        type: DataTypes.STRING,
        allowNull: true
    },
    amount: {
        type: DataTypes.FLOAT,
        allowNull: false,
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    inclusiveTax: {
        type: DataTypes.BOOLEAN,
        allowNull: true
    },
    showInvoice : {
        type: DataTypes.BOOLEAN,
        allowNull: true
    },
    category: {
        type: DataTypes.STRING,
        allowNull: true,
        defaultValue: 'item'
    }
}, {
    freezeTableName: true
})

HistoryPaymentDetail.belongsTo(HistoryPayment, { onDelete : "CASCADE"});
HistoryPayment.hasMany(HistoryPaymentDetail);

export default HistoryPaymentDetail;