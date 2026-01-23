import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Vendor from "./Vendor.js";
import ShortUniqueId from "short-uuid";
import HistoryPayment from "./HistoryPayment.js";
import VendorVoucher from "./VendorVoucher.js";

const VendorVoucherComment = db.define(
  "vendor_voucher_comment",
  {
    rating: {
      type: DataTypes.INTEGER,
    },
    message: {
      type: DataTypes.TEXT("long"),
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    isVisible: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    reply: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
  },
);

VendorVoucherComment.belongsTo(Vendor, { onDelete: "CASCADE" });
Vendor.hasMany(VendorVoucherComment);
VendorVoucherComment.belongsTo(HistoryPayment, { onDelete: "CASCADE" });
HistoryPayment.hasMany(VendorVoucherComment);
VendorVoucherComment.belongsTo(VendorVoucher, { onDelete: "CASCADE" });
VendorVoucher.hasMany(VendorVoucherComment);

export default VendorVoucherComment;
