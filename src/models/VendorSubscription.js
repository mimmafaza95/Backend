import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Package from "./Package.js";
import VendorMikrotik from "./VendorMikrotik.js";
import Users from "./Users.js";

const VendorSubscription = db.define('vendor_subcription', {
  startDate: {
    type: DataTypes.DATEONLY,
    allowNull: false,
    get() {
      const rawValue = this.getDataValue('startDate');
      return rawValue instanceof Date ? rawValue.toISOString().split('T')[0] : rawValue;
    }
  },
  endDate: {
    type: DataTypes.DATEONLY,
    allowNull: false,
    get() {
      const rawValue = this.getDataValue('endDate');
      return rawValue instanceof Date ? rawValue.toISOString().split('T')[0] : rawValue;
    }
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'disable'
  },
  paymentStatus: {
    type: DataTypes.STRING,
    defaultValue: 'PENDING'
  },
  maxCustomer: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  maxRouter: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  maxSmtp: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  maxDevice: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  accessRadius: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  accessPushNotification: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  autoSuspend: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  isPaymentCustom: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  packageId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  price: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  listApiAcceptPayment: {
    type: DataTypes.STRING,
    defaultValue: 'default'
  },
}, {
  freezeTableName: true
})

VendorSubscription.belongsTo(Users, { onDelete: 'CASCADE' });
Users.hasOne(VendorSubscription);
VendorSubscription.belongsTo(Package, { onDelete: 'SET NULL' });
Package.hasMany(VendorSubscription);
export default VendorSubscription;