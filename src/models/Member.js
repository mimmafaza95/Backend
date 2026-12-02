import db from "../config/database.js";
import { DataTypes } from "sequelize";
import Users from "./Users.js";
import Vendor from "./Vendor.js";
import VendorPackage from "./VendorPackage.js";
import VendorOdp from "./vendorOdp.js";
import VendorRegion from "./VendorRegion.js";
import TaxMasters from "./TaxModule.js";
import DiscountMasters from "./DiscountMasters.js";

const Member = db.define(
  "member",
  {
    customerCode: {
      type: DataTypes.STRING,
    },
    hotspotId: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "ID hotspot wajib di isi",
        },
      },
    },
    username: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Username wajib di isi",
        },
      },
    },
    password: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Password wajib di isi",
        },
      },
    },
    profile: {
      type: DataTypes.STRING,
      validate: {
        notEmpty: {
          msg: "Profile wajib di isi",
        },
      },
    },
    price: {
      type: DataTypes.INTEGER,
      validate: {
        notEmpty: {
          msg: "Harga wajib di isi",
        },
      },
    },
    whatsappNo: {
      type: DataTypes.STRING,
    },
    isolir: {
      type: DataTypes.BOOLEAN,
      validate: {
        notEmpty: {
          msg: "Status isolir wajib di isi false atau true",
        },
      },
    },
    memberType: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    useRadius: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    status: {
      type: DataTypes.INTEGER,
      defaultValue: 1,
    },
    vendorOdpId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    address: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    billingDate: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    billingTime: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: "12:30",
    },
    imageHome: {
      type: DataTypes.TEXT("long"),
      allowNull: true,
    },
    nik: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    latitude: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    longitude: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    autoSuspend: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    taxable: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    inclusiveTax: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    isConnected: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    billingType: {
      type: DataTypes.STRING,
      defaultValue: "fixed",
    },
    dueDateInterval: {
      type: DataTypes.INTEGER,
      defaultValue: 5,
    },
    isolirInterval: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    createInvoice: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      comment: "Otomatis buat invoice bulanan untuk member ini",
    },
    discountStartDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
      comment: "Tanggal mulai diskon untuk member ini",
    },
    registeredDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    installationDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    customerType: {
      type: DataTypes.STRING,
      defaultValue: "personal",
    },
    salesId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    isMitraDefault: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: "Baris member default milik akun mitra (bukan pelanggan)",
    },
    remotePort: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: "80",
    },
    installationFee: {
      type: DataTypes.DECIMAL(15, 2),
      defaultValue: 0,
    },
    coaAccountId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    memberId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "ID pelanggan lain yang berelasi (khusus Hotspot)",
    },
    odpPort: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "Nomor port pada ODP",
    },
    isRegisteredViaPublic: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      comment: "Apakah terdaftar melalui form publik",
    },
    registeredAt: {
      type: DataTypes.DATE,
      allowNull: true,
      comment: "Tanggal pendaftaran melalui form publik",
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
      comment: "Catatan dari pelanggan",
    },
    uniqueCodes: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "Kode unik per pelanggan untuk invoice",
    },
  },
  {
    freezeTableName: true,
  },
);

Member.belongsTo(Users, {
  as: "sales",
  foreignKey: "salesId",
  onDelete: "SET NULL",
});
Users.hasMany(Member, { as: "salesMembers", foreignKey: "salesId" });

Member.belongsTo(Users, { onDelete: "cascade" });
Users.hasOne(Member);

Member.belongsTo(Vendor, { onDelete: "cascade" });
Vendor.hasMany(Member);

Member.belongsTo(VendorPackage, { onDelete: "SET NULL", onUpdate: "CASCADE" });
VendorPackage.hasMany(Member);

Member.belongsTo(VendorOdp, { onDelete: "CASCADE" });
VendorOdp.hasMany(Member);

VendorRegion.hasMany(Member, { as: "members", foreignKey: "vendorRegionId" });
Member.belongsTo(VendorRegion, {
  as: "vendorRegion",
  foreignKey: "vendorRegionId",
});

Member.belongsTo(TaxMasters, { onDelete: "SET NULL" });
TaxMasters.hasOne(Member);

Member.belongsTo(DiscountMasters, { onDelete: "SET NULL" });
DiscountMasters.hasMany(Member);

// Relasi ke pelanggan lain (khusus Hotspot)
Member.belongsTo(Member, { as: "relatedMember", foreignKey: "memberId", onDelete: "SET NULL" });
Member.hasMany(Member, { as: "relatedMembers", foreignKey: "memberId" });

export default Member;
