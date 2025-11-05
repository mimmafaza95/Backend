import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import CompanyInformation from "./CompanyInformation.js";


const VendorConfigAcs = db.define('vendor_config_acs', {
    url: {
        type: DataTypes.STRING,
        allowNull: true,
        validate: {
            notEmpty: {
                msg: 'URL wajib di isi'
            }
        }
    },
    jwtToken: {
        type: DataTypes.TEXT('long'),
        allowNull: true,
    },
})

// VendorConfigAcs.belongsTo(Vendor, { onDelete: 'CASCADE' })
VendorConfigAcs.belongsTo(CompanyInformation, { onDelete : 'CASCADE'});
export default VendorConfigAcs;