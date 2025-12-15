import { DataTypes } from "sequelize";
import db from "../config/database.js";
import CompanyInformation from "./CompanyInformation.js";

const TaxMasters = db.define('tax_masters', {
    description: {
        type: DataTypes.STRING(150),
        allowNull: false
    },

    /**
     * ===== PPN =====
     */
    percentage: {
        type: DataTypes.DECIMAL(6, 3),
        allowNull: false,
        comment: 'PPN percentage'
    },

    /**
     * ===== BHP & USO =====
     * Ditanggung perusahaan
     */
    isBhpUso: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Enable BHP and/or USO'
    },

    bhpPercentage: {
        type: DataTypes.DECIMAL(6, 3),
        allowNull: true,
        comment: 'BHP percentage (company expense)'
    },

    usoPercentage: {
        type: DataTypes.DECIMAL(6, 3),
        allowNull: true,
        comment: 'USO percentage (company expense)'
    },

    showBhpUso: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Show BHP & USO in invoice'
    },

    isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    },

}, {
    freezeTableName: true
})

TaxMasters.belongsTo(CompanyInformation, { onDelete: 'CASCADE' });
CompanyInformation.hasMany(TaxMasters);

export default TaxMasters;