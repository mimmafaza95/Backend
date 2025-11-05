import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js"

const VendorRadius = db.define('vendor_radius', {
    serverName: {
        type: DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Nama server wajib di isi"
            }
        }
    }, 
    mikrotikIp: {
        type: DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "IP wajib di isi"
            }
        }
    },
    secret: {
        type: DataTypes.STRING,
        validate : {
            notEmpty : {
                msg : "Secret radius wajib di isi"
            }
        }
    },
}, {
    freezeTableName: true
})

VendorRadius.belongsTo(Vendor, { onDelete: "CASCADE" });
Vendor.hasOne(VendorRadius);
export default VendorRadius;