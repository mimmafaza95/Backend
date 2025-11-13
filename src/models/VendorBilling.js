import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import VendorSmtp from "./VendorSmtp.js";
import WhatsappModule from "./WhatsappModule.js";
import Users from "./Users.js";

const VendorBilling = db.define('vendor_billing', {
    name: {
        type: DataTypes.STRING,
        allowNull: true,
    },
    billingDate: {
        type: DataTypes.STRING, 
        validate: {
            notEmpty: {
                msg: "Tanggal Penagihan wajib di isi"
            },
        }
    }, 
    billingTime: {
        type: DataTypes.STRING,
        validate: {
            notEmpty: {
                msg: "Waktu wajib di isi"
            }
        }
    },
    type: {
        type: DataTypes.STRING,
        allowNull: true,
        validate: {
            notEmpty: {
                msg: "Type penjadwalan wajib di tentukan"
            }
        }
    },
    messageWhatsapp: {
        type: DataTypes.TEXT('long'),
        validate: {
            notEmpty: {
                msg: "Isi pesan belum di tentukan"
            }
        }
    },
    messageWhatsappIsolir: {
        type: DataTypes.TEXT('long'),
        validate: {
            notEmpty: {
                msg: "Isi pesan isolir belum di tentukan"
            }
        }
    },
    messageEmail: {
        type: DataTypes.TEXT('long'),
        allowNull: true,
        validate: {
            notEmpty: {
                msg: "Isi pesan belum di tentukan"
            }
        }
    },
    isEmail: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    isWhatsapp: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    pushNotification: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    autoSuspend: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    numberOfDaySuspend: {
        type: DataTypes.INTEGER,
        defaultValue: 3
    },
    isActive: {
        type: DataTypes.BOOLEAN,
    },
    vendorSmtpId: {
        type: DataTypes.INTEGER,
        validate: {
            notEmpty: {
                msg: "SMTP wajib di isi"
            }
        }
    }
}, {
    freezeTableName: true
});

VendorBilling.belongsTo(Vendor, { onDelete: 'cascade' });
VendorBilling.belongsTo(VendorSmtp, { onDelete: 'SET NULL' });
VendorSmtp.hasMany(VendorBilling);
VendorBilling.belongsTo(Users, { onDelete : 'CASCADE'});
VendorBilling.belongsTo(WhatsappModule, { onDelete: 'SET NULL' });
WhatsappModule.hasOne(VendorBilling);
export default VendorBilling;