import { DataTypes } from "sequelize";
import db from "../config/database.js";
import TaxGroup from "./TaxGroup.js";
import TaxModule from "./TaxModule.js";


const TaxGroupItems = db.define('tax_group_items', {
    sequence: {
        type: DataTypes.INTEGER, 
        allowNull: true
    },
    showInvoice: {
        type: DataTypes.BOOLEAN,
        allowNull: true
    },
}, {
    freezeTableName: true 
});

TaxGroupItems.belongsTo(TaxModule, { onDelete : 'CASCADE'});
TaxModule.hasMany(TaxGroupItems);

TaxGroupItems.belongsTo(TaxGroup, { onDelete: 'CASCADE' });
TaxGroup.hasMany(TaxGroupItems);

export default TaxGroupItems;