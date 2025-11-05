import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const VendorSmtp = db.define('vendor_smtp', {
    name : {
        type : DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Email wajib di isi"
            },
        }
    },
    host: {
        type: DataTypes.STRING,
    },
    port: {
        type: DataTypes.STRING
    },
    security: {
        type: DataTypes.STRING
    },
    email: {
        type: DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Email wajib di isi"
            },
            isEmail : {
                msg : "Email tidak valid"
            }
        }
    },
    username: {
        type: DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Username wajib di isi"
            }
        }
    },
    password: {
        type: DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Password wajib di isi"
            }
        }
    },
    isDefault : {
        type : DataTypes.BOOLEAN,
        defaultValue : false
    }
}, {
    freezeTableName: true
});

VendorSmtp.belongsTo(Users, { onDelete: 'cascade' })
Users.hasMany(VendorSmtp);
export default VendorSmtp;