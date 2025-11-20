import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import Users from "./Users.js";

const VoucherGenerator = db.define('voucher_generator', {
    ticketCode: {
        type: DataTypes.STRING
    },
    isPassword: {
        type: DataTypes.BOOLEAN
    },
    duration: {
        type: DataTypes.STRING,
    },
    profile: {
        type: DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Paket voucher wajib di isi"
            }
        }
    },
    voucherLength: {
        type: DataTypes.INTEGER,
        validate : {
            notEmpty : {
                msg : "Panjang huruf wajib di isi"
            }
        }
    },
    prefix: {
        type: DataTypes.STRING
    },
    price: {
        type: DataTypes.FLOAT
    },
    resellerPrice: {
        type: DataTypes.FLOAT
    },
    totalPrice: {
        type: DataTypes.FLOAT
    },
    combination: {
        type: DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Kombinasi wajib di pilih"
            }
        }
    },
    voucherAmount: {
        type: DataTypes.INTEGER,
        validate : {
            notEmpty : {
                msg : "Jumlah voucher wajib di isi"
            }
        }
    },
    status: {
        type: DataTypes.STRING
    },
    statusGenerate: {
        type: DataTypes.INTEGER
    },
    useRadius : {
        type: DataTypes.BOOLEAN
    },
    voucherDescription : {
        type : DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Deskripsi voucher wajib di isi"
            }
        }
    },
    mikrotikList : {
        type : DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Server mikrotik wajib di isi"
            }
        }
    },
    lockMacAddress : {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
    limitUptime: {
        type: DataTypes.STRING
    },
}, {
    freezeTableName: true
})

VoucherGenerator.belongsTo(Users, { as : 'user', onDelete : "CASCADE"})
VoucherGenerator.belongsTo(Users, { as : 'reseller', onDelete : "CASCADE"})
VoucherGenerator.belongsTo(Vendor,{onDelete : "CASCADE"});
Vendor.hasMany(VoucherGenerator);
Users.hasOne(VoucherGenerator);
export default VoucherGenerator;