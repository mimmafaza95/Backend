import AffiliateShopProduct from "../../models/AffiliateShopProduct.js";
import * as Sentry from "@sentry/node";

export const getPublicProducts = async (req, res) => {
  try {
    const { category, search, page, pageSize = 20 } = req.query;
    let where = { isActive: true };
    if (category && category !== "all") {
      where.category = category;
    }
    if (search) {
      const { Op } = await import("sequelize");
      where.title = { [Op.like]: `%${search}%` };
    }
    const options = {
      where,
      attributes: [
        "id",
        "title",
        "description",
        "price",
        "imageUrl",
        "affiliateUrl",
        "category",
        "sortOrder",
      ],
      order: [
        ["sortOrder", "ASC"],
        ["createdAt", "DESC"],
      ],
    };
    if (page) {
      options.limit = Number(pageSize);
      options.offset = (Number(page) - 1) * Number(pageSize);
    }
    const count = await AffiliateShopProduct.count({ where });
    const rows = await AffiliateShopProduct.findAll(options);
    return res.json({ success: true, data: { count, rows } });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const getPublicCategories = async (req, res) => {
  try {
    const categories = [
      { value: "ftth", label: "FTTH" },
      { value: "ont", label: "ONT / ONU" },
      { value: "olt", label: "OLT" },
      { value: "mikrotik", label: "Mikrotik / Router" },
      { value: "kabel_fiber", label: "Kabel Fiber Optik" },
      { value: "konektor", label: "Konektor & Patch Cord" },
      { value: "splitter", label: "Splitter" },
      { value: "odp", label: "ODP / Closure" },
      { value: "alat_jaringan", label: "Alat Jaringan" },
      { value: "server", label: "Server & Rack" },
      { value: "aksesoris", label: "Aksesoris" },
      { value: "lainnya", label: "Lainnya" },
    ];
    return res.json({ success: true, data: categories });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
