
import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import CompanyInformation from "./CompanyInformation.js";

const TaskGroup = db.define('task_group', {
    id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: DataTypes.INTEGER
    }, 
    title: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: {
            notEmpty: {
                msg: "Judul wajib diisi"
            }
        }
    },
    description: {
        type: DataTypes.TEXT('long'),
        allowNull: false,
    },
    icon: {
        type: DataTypes.STRING,
        allowNull: true,
    },
    vendorId: {
        type: DataTypes.STRING,
        allowNull: false
    },
    transDate: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    indexGroup: {
        type: DataTypes.INTEGER,
        allowNull: false
    }
}, {
    freezeTableName: true
});

TaskGroup.belongsTo(CompanyInformation, { onDelete: 'CASCADE'});
TaskGroup.belongsTo(Vendor, { onDelete: 'CASCADE', onUpdate: 'CASCADE' });
Vendor.hasMany(TaskGroup);
export default TaskGroup;
