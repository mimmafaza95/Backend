import { DataTypes } from "sequelize";
import db from "../config/database.js";
import CompanyInformation from "./CompanyInformation.js";


const TaxGroup = db.define('tax_group', {
    name: {
        type: DataTypes.STRING, 
        allowNull: true
    },
    isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: true
    },
    isDefault: { 
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
},{
    freezeTableName: true
});

TaxGroup.belongsTo(CompanyInformation, { onDelete : 'CASCADE'});
CompanyInformation.hasMany(TaxGroup);
export default TaxGroup;