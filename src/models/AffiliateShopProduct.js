import db from "../config/database.js";
import { DataTypes } from "sequelize";

const AffiliateShopProduct = db.define(
  "affiliate_shop_products",
  {
    title: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    price: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    priceRaw: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },
    imageUrl: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    affiliateUrl: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    category: {
      type: DataTypes.ENUM(
        "ftth",
        "ont",
        "olt",
        "mikrotik",
        "kabel_fiber",
        "konektor",
        "splitter",
        "odp",
        "alat_jaringan",
        "server",
        "aksesoris",
        "lainnya"
      ),
      defaultValue: "lainnya",
    },
    sortOrder: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    crawledAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    freezeTableName: true,
    timestamps: true,
  }
);

export default AffiliateShopProduct;
