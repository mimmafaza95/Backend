import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Member from "./Member.js";


const MemberAttachment = db.define('member_attachment', {
    imagePath: {
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
    previewPath: {
        type: DataTypes.TEXT('long'),
        allowNull: true
    },
    fileName: {
        type: DataTypes.STRING,
        allowNull: true
    },
    fileSize: {
        type: DataTypes.STRING,
        allowNull: true
    },
    previewDocumentType: {
        type: DataTypes.STRING,
        allowNull: true
    },
}, {
    freezeTableName: true
})

MemberAttachment.belongsTo(Member, { onDelete: 'CASCADE' });
Member.hasMany(MemberAttachment);
export default MemberAttachment;