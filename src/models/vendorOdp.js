import db from "../config/database.js";
import { DataTypes, Sequelize } from "sequelize";
import VendorMikrotik from "./VendorMikrotik.js";

const VendorOdp = db.define('vendor_odp', {
    name: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: "Penamaan wajib di isi"
            }
        }
    },
    totalPort: {
        type: DataTypes.INTEGER,
        validate: {
            notEmpty: {
                msg: "Port yang tersedia wajib di isi"
            },
            min: {
                args : [1],
                msg : "Masukan setidak nya 1"
            }
        }
    },
    portAvailable: {
        type: DataTypes.INTEGER,
        validate: {
            notEmpty: {
                msg: "Port yang tersedia wajib di isi"
            }
        }
    },
    portUsed: {
        type: DataTypes.INTEGER,
        validate: {
            notEmpty: {
                msg: "Port yang digunakan wajib di isi"
            }
        }
    },
    latitude: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: "Lokasi wajib di isi"
            }
        }
    },
    longitude: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: "Lokasi wajib di isi"
            }
        }
    },
    imageOdp : {
        type : Sequelize.STRING,
        allowNull: true
    },
    type : {
        type : Sequelize.STRING,
        allowNull: false,
        defaultValue : 'odp'
    },
    vendorMikrotikId : {
        type: Sequelize.INTEGER,
        validate : {
            notEmpty : {
                msg : 'Server wajib di pilih'
            }
        }
    }
}, {
    freezeTableName: true
})

VendorOdp.belongsTo(VendorMikrotik, { onDelete: "CASCADE" });
VendorMikrotik.hasMany(VendorOdp);
VendorOdp.belongsTo(VendorOdp, { onDelete : 'SET NULL'});

export default VendorOdp;
