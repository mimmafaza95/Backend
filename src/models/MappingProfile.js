import db from "../config/database.js";
import { DataTypes } from "sequelize";
import VendorPackage from "./VendorPackage.js";
import VendorMikrotik from "./VendorMikrotik.js";


const MappingProfile = db.define('mapping_profile', {
    profile: {
        type: DataTypes.STRING
    }, 
    profileId: { 
        type: DataTypes.STRING
    },
}, {
    freezeTableName: true
})  

MappingProfile.belongsTo(VendorPackage, { onDelete: 'CASCADE' });
MappingProfile.belongsTo(VendorMikrotik, { onDelete : "CASCADE"});
VendorPackage.hasMany(MappingProfile);
VendorMikrotik.hasMany(MappingProfile);

export default MappingProfile;