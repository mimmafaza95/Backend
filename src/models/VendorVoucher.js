import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import ShortUniqueId from 'short-uuid';
const translator = ShortUniqueId();

const VendorVoucher = db.define('vendor_voucher', {
    id: {
        type: DataTypes.STRING,
        defaultValue: () => translator.new(),
        primaryKey: true,
    },
    name: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: "Nama voucher wajib di isi"
            }
        }
    },
    isUsername: {
        type: DataTypes.BOOLEAN
    },
    isPassword: {
        type: DataTypes.BOOLEAN
    },
    price: {
        type: DataTypes.FLOAT,
        allowNull: false,
        validate: {
            notEmpty: {
                msg: "Harga tidak boleh kosong"
            },
            min: {
                args: [1000],
                msg: "Harga tidak boleh kurang dari Rp 1.000"
            },
            notNull: {
                msg: "Harga tidak boleh kosong"
            }
        }
    },
    serverProfile: {
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
    profile: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: "Profile wajib di isi"
            }
        }
    },
    duration: {
        type: DataTypes.STRING
    },
    description: {
        type: DataTypes.STRING
    },
    status: {
        type: DataTypes.INTEGER
    },
    voucherLength: {
        type: DataTypes.INTEGER
    },
    combination: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: "Kombinasi wajib di pilih"
            }
        }
    },
    prefix: {
        type: DataTypes.STRING
    },
    limitUptime: {
        type: DataTypes.STRING
    },
}, {
    freezeTableName: true
})

VendorVoucher.belongsTo(Vendor, { onDelete: "CASCADE" })
Vendor.hasMany(VendorVoucher);
export default VendorVoucher;