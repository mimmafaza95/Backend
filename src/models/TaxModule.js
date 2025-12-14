import { DataTypes } from "sequelize";
import db from "../config/database.js";
import ChartOfAccount from "./ChartOfAccount.js";

const TaxModule = db.define('tax_module', {
    name: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
            notEmpty: {
                msg: "Nama Wajib Di Isi"
            }
        }
    },
    code: {
        type: DataTypes.STRING,
        allowNull: true,
        validate: {
            notEmpty: {
                msg: "Kode Wajib Di Isi"
            }
        }
    },
    percentage: {
        type: DataTypes.FLOAT,
        allowNull: false,
        validate: {
            notEmpty: {
                msg: "Persentasi Wajib Di Isi"
            }
        }
    },
    calculationType: {
        type: DataTypes.ENUM(['exclusive', 'inclusive', 'custom']),
        allowNull: false,
        validate: {
            notEmpty: {
                msg: "Tipe kalkulasi Wajib Di Isi"
            }
        }
    },
    formula: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    },
    description: {
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
    
}, {
    freezeTableName: true
})

TaxModule.belongsTo(ChartOfAccount, {
    foreignKey : 'expenseCoaId',
    as : 'expense_account',
})

TaxModule.belongsTo(ChartOfAccount, {
    foreignKey : 'liabilityCoaId',
    as : 'liability_account',
})

export default TaxModule;