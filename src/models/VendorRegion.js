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
    latitude: {
        type: DataTypes.DECIMAL(10, 7),
        allowNull: true
    },
    longitude: {
        type: DataTypes.DECIMAL(10, 7),
        allowNull: true
    },
    regionType: {
        type: DataTypes.STRING,
        allowNull: true
    },
    regionCode: {
        type: DataTypes.STRING,
        allowNull: true
    },
    regionParent: {
        type: DataTypes.STRING,
        allowNull: true
    },
    geoJson: {
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
},{
    freezeTableName: true
})

VendorRegion.belongsTo(CompanyInformation, { onDelete : 'CASCADE'});

export default VendorRegion; 