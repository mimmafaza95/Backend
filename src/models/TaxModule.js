import { DataTypes } from "sequelize";
import db from "../config/database.js";
import User from "./Users.js";


const TaxModule = db.define('tax_module', {
    name: {
        type: DataTypes.STRING,
        allowNull: false,
        validate : {
            notEmpty : {
                msg : "Nama Wajib Di Isi"
            }
        }
    }, 
    percentage: {
        type: DataTypes.FLOAT,
        allowNull: false,
        validate : {
            notEmpty : {
                msg : "Persentasi Wajib Di Isi"
            }
        }
    },
    description: {
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
    showInvoice: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue : false
    },
},{
    freezeTableName: true
})

 
TaxModule.belongsTo(User,{ onDelete : "CASCADE"});
User.hasMany(TaxModule);

export default TaxModule;