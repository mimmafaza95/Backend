import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Member from "./Member.js";


const MemberTax = db.define('member_tax', {
    taxName: {
        type: DataTypes.STRING,
        allowNull: true
    },
    taxPercentage: {
        type: DataTypes.FLOAT
    },
    taxAmount: {
        type: DataTypes.DECIMAL(15, 2)
    },
    taxModuleId: {
        type: DataTypes.INTEGER,
    },
    memberId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: {
            model: 'member',
            key: 'id',
        },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
    },
    taxable : {
        type : DataTypes.BOOLEAN,
        allowNull: true
    },
    inclusiveTax : {
        type : DataTypes.BOOLEAN,
        allowNull: true
    },
},{
    freezeTableName: true
})

MemberTax.belongsTo(Member, { onDelete : "CASCADE"})
Member.hasMany(MemberTax);
export default MemberTax;