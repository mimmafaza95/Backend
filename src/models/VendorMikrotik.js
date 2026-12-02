import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";

const VendorMikrotik = db.define('vendor_mikrotik', {
    name: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: 'Penamaan wajib di isi'
            }
        }
    },
    host: {
        type: DataTypes.TEXT,
        validate: {
            notEmpty: {
                msg: "Host wajib di isi"
            }
        }
    },
    ip: {
        type: DataTypes.TEXT,
    },
    port: {
        type: DataTypes.TEXT
    },
    username: {
        type: DataTypes.TEXT,
        allowNull: false,
        validate: {
            notEmpty: {
                msg: "Username wajib di isi"
            },
            notNull: {
                msg: 'Username wajib di isi'
            }
        }
    },
    password: {
        type: DataTypes.TEXT,
        allowNull: false,
        validate: {
            notEmpty: {
                msg: "Password wajib di isi"
            },
            notNull: {
                msg: "Password wajib di isi"
            }
        }
    },
    usernameVpn: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    passwordVpn: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    dstPort : {
        type : DataTypes.TEXT('long'),
        allowNull: true
    },
    error_status: {
        type: DataTypes.TEXT('long')
    },
    isActive: {
        type: DataTypes.BOOLEAN
    },
    accessType: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: 'Metode Akses wajib di isi '
            }
        }
    },
    model: {
        type: DataTypes.STRING
    },
    host_remote_router: {
        type: DataTypes.STRING
    },
    latitude: {
        type: DataTypes.STRING,
        allowNull: true
    },
    longitude: {
        type: DataTypes.STRING,
        allowNull: true
    },
    sourceMikrotikId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
}, {
    freezeTableName: true
})

VendorMikrotik.belongsTo(Users, { onDelete: 'CASCADE' });
Users.hasMany(VendorMikrotik);
export default VendorMikrotik;