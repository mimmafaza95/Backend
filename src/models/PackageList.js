import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Package from "./Package.js";

const PackageList = db.define('package_list', {
    name: {
        type: DataTypes.STRING
    },
    show : {
        type : DataTypes.BOOLEAN
    }
},{
    freezeTableName: true
});

PackageList.belongsTo(Package,{onDelete: 'CASCADE'});
Package.hasMany(PackageList);
export default PackageList;