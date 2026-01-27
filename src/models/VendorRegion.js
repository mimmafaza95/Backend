import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";


const VendorRegion = db.define('vendor_region', {
    name: {
        type: DataTypes.STRING,
        allowNull: true,
        validate: {
            notEmpty: {
                msg: 'Wilayah wajib di isi'
            }
        }
    },
},{
    freezeTableName: true
})

VendorRegion.belongsTo(CompanyInformation, { onDelete : 'CASCADE'});

export default VendorRegion; 