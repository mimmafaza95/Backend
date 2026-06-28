import { DataTypes } from "sequelize";
import db from "../config/database.js";
import Vendor from "./Vendor.js";
import Member from "./Member.js";
import CompanyInformation from "./CompanyInformation.js";



const DeviceAcs = db.define('device_acs', {
    SSID: {
        type: DataTypes.STRING,
        allowNull: true
    },
    serialNumber: {
        type: DataTypes.TEXT('long'),
        allowNull: true,
    },
    macAddress: {
        type: DataTypes.STRING,
        allowNull: true,
        validate: {
            notEmpty: {
                msg: "Format MAC Address tidak valid"
            }
        }
    },
    deviceId: {
        type: DataTypes.TEXT('long'),
        allowNull: true,
    },
    memberId : {
        type : DataTypes.INTEGER,
        validate : {
            notEmpty : {
                msg : "Pelanggan wajib di isi"
            }
        }
    },
    vendorId : {
        type : DataTypes.INTEGER,
        allowNull: true
    },
    parameters : {
        type : DataTypes.TEXT('long'),
        allowNull: true
    },
    ssid_visibility : {
        type : DataTypes.TEXT('long'),
        allowNull: true
    },
    status : {
        type : DataTypes.ENUM('aktif','nonaktif'),
        defaultValue: 'nonaktif',
        allowNull: false
    }
})


DeviceAcs.belongsTo(Vendor, { onDelete: "CASCADE" })
DeviceAcs.belongsTo(Member, { onDelete: "SET NULL" })
DeviceAcs.belongsTo(CompanyInformation, { onDelete : 'CASCADE'})
export default DeviceAcs;