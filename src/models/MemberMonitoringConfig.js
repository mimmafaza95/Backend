import db from "../config/database.js";
import { DataTypes } from "sequelize";
import CompanyInformation from "./CompanyInformation.js";
import WhatsappModule from "./WhatsappModule.js";
import VendorSmtp from "./VendorSmtp.js";

const MemberMonitoringConfig = db.define('member_monitoring_config', {
    scope: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'customer',
    },
    isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
    // Channel
    isWhatsapp: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    isEmail: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    // Scheduler
    scheduleInterval: {
        type: DataTypes.INTEGER, // menit
        allowNull: false,
        defaultValue: 15
    },

    // Toast notifikasi up/down in-app
    isToastDown: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
    },
    isToastUp: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
    },

    // Status internal
    isScriptInstalled: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
    }
}, {
    freezeTableName: true
});

MemberMonitoringConfig.belongsTo(CompanyInformation, { onDelete: 'CASCADE' });
CompanyInformation.hasMany(MemberMonitoringConfig);


MemberMonitoringConfig.belongsTo(WhatsappModule , { onDelete: 'SET NULL' });
WhatsappModule.hasMany(MemberMonitoringConfig);

MemberMonitoringConfig.belongsTo(VendorSmtp, { onDelete: 'SET NULL' });
VendorSmtp.hasMany(MemberMonitoringConfig);

export default MemberMonitoringConfig;