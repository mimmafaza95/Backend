import db from "../config/database.js";
import { DataTypes } from "sequelize";
import JournalVoucher from "./JournalVoucher.js";
import ChartOfAccount from "./ChartOfAccount.js";

const JournalVoucherDetail = db.define('journal_voucher_detail', {
    amountType: {
        type: DataTypes.ENUM(['DEBIT', 'CREDIT'])
    },
    debit: {
        type: DataTypes.DECIMAL(15, 2)
    },
    credit: {
        type: DataTypes.DECIMAL(15, 2)
    },
    description: { 
        type: DataTypes.TEXT('long')
    },
}, {
    freezeTableName: true
});

JournalVoucherDetail.belongsTo(JournalVoucher, { onDelete: "CASCADE" });
JournalVoucher.hasMany(JournalVoucherDetail);
JournalVoucherDetail.belongsTo(ChartOfAccount, { onDelete: "SET NULL" });
ChartOfAccount.hasMany(JournalVoucherDetail);
export default JournalVoucherDetail;