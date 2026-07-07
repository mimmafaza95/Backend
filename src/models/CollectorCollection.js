import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";
import Vendor from "./Vendor.js";
import Member from "./Member.js";
import HistoryPayment from "./HistoryPayment.js";
import JournalVoucher from "./JournalVoucher.js";

const CollectorCollection = db.define(
  "collector_collections",
  {
    vendorId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    collectorId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    memberId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    historyPaymentId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    amount: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    commissionEarned: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
    },
    status: {
      type: DataTypes.INTEGER,
      defaultValue: 1,
      comment: "1: Collected, 2: Deposited, 3: Verified",
    },
    note: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    paymentImage: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    depositDate: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    verifiedDate: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    journalVoucherId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

CollectorCollection.belongsTo(Vendor, {
  foreignKey: "vendorId",
  onDelete: "CASCADE",
});
Vendor.hasMany(CollectorCollection, { foreignKey: "vendorId" });

CollectorCollection.belongsTo(Users, {
  as: "collector",
  foreignKey: "collectorId",
  onDelete: "CASCADE",
});
Users.hasMany(CollectorCollection, { foreignKey: "collectorId" });

CollectorCollection.belongsTo(Member, {
  foreignKey: "memberId",
  onDelete: "CASCADE",
});
Member.hasMany(CollectorCollection, { foreignKey: "memberId" });

CollectorCollection.belongsTo(HistoryPayment, {
  foreignKey: "historyPaymentId",
  onDelete: "CASCADE",
});
CollectorCollection.belongsTo(JournalVoucher, {
  foreignKey: "journalVoucherId",
});
JournalVoucher.hasMany(CollectorCollection, { foreignKey: "journalVoucherId" });

export default CollectorCollection;
