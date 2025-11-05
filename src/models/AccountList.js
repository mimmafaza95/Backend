import db from "../config/database.js";
import { DataTypes } from "sequelize";
import VoucherGenerator from "./VoucherGenerator.js";
import ShortUniqueId from 'short-uuid';
import Vendor from "./Vendor.js";
import Member from "./Member.js";
const translator = ShortUniqueId();

const AccountList = db.define('account_list', {
    id: {
        type: DataTypes.STRING,
        defaultValue: () => translator.new(), 
        primaryKey: true,
    },
    username: {
        type: DataTypes.STRING
    },
    password: {
        type: DataTypes.STRING
    },
    profile: {
        type: DataTypes.STRING
    },
    duration: {
        type: DataTypes.STRING
    },
    durationView: {
        type: DataTypes.STRING
    },
    status: {
        type: DataTypes.INTEGER
    },
    accountType : {
        type : DataTypes.ENUM(['customer','voucher'])
    },
    vendorId: {
        type: DataTypes.STRING
    },
},{
    freezeTableName: true
});

AccountList.belongsTo(VoucherGenerator, { onDelete: "CASCADE" });
AccountList.belongsTo(Member, {onDelete : "CASCADE"});
Member.hasOne(AccountList);
VoucherGenerator.hasOne(AccountList);
export default AccountList;