import AffiliateShopProduct from "../../models/AffiliateShopProduct.js";
import { crawlShopeeProduct } from "../../services/shopeeCrawlService.js";
import { Op } from "sequelize";
import * as Sentry from "@sentry/node";

export const listProducts = async (req, res) => {
  try {
    const { page, pageSize = 20, search, category } = req.query;
    let where = {};
    if (search) {
      where.title = { [Op.like]: `%${search}%` };
    }
    if (category && category !== "all") {
      where.category = category;
    }
    const options = { where, order: [["sortOrder", "ASC"], ["createdAt", "DESC"]] };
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

export const getProductDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const product = await AffiliateShopProduct.findByPk(id);
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan" });
    }
    return res.json({ success: true, data: product });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createProduct = async (req, res) => {
  try {
    const { title, description, price, priceRaw, imageUrl, affiliateUrl, category, sortOrder, isActive } =
      req.body;
    if (!affiliateUrl) {
      return res
        .status(400)
        .json({ success: false, message: "URL affiliate wajib diisi" });
    }
    const data = await AffiliateShopProduct.create({
      title: title || "Produk",
      description,
      price,
      priceRaw,
      imageUrl,
      affiliateUrl,
      category: category || "lainnya",
      sortOrder: sortOrder || 0,
      isActive: isActive !== undefined ? isActive : true,
    });
    return res.json({
      success: true,
      message: "Produk berhasil ditambahkan",
      data,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const createProductWithCrawl = async (req, res) => {
  try {
    const { url, category, sortOrder } = req.body;
    if (!url) {
      return res
        .status(400)
        .json({ success: false, message: "URL Shopee wajib diisi" });
    }
    const crawlResult = await crawlShopeeProduct(url);
    if (!crawlResult.success) {
      return res.status(400).json({
        success: false,
        message: crawlResult.message || "Gagal crawl data produk dari Shopee",
      });
    }
    const data = await AffiliateShopProduct.create({
      title: crawlResult.data.title || "Produk Shopee",
      description: crawlResult.data.description,
      price: crawlResult.data.price,
      priceRaw: crawlResult.data.priceRaw,
      imageUrl: crawlResult.data.imageUrl,
      affiliateUrl: url,
      category: category || "lainnya",
      sortOrder: sortOrder || 0,
      isActive: true,
      crawledAt: new Date(),
    });
    return res.json({
      success: true,
      message: "Produk berhasil ditambahkan dengan data crawl",
      data,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const crawlProduct = async (req, res) => {
  try {
    const { url } = req.body;
    if (!url) {
      return res
        .status(400)
        .json({ success: false, message: "URL Shopee wajib diisi" });
    }
    const result = await crawlShopeeProduct(url);
    return res.json(result);
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, price, priceRaw, imageUrl, affiliateUrl, category, sortOrder, isActive } =
      req.body;
    const product = await AffiliateShopProduct.findByPk(id);
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan" });
    }
    await product.update({
      title,
      description,
      price,
      priceRaw,
      imageUrl,
      affiliateUrl,
      category,
      sortOrder,
      isActive,
    });
    return res.json({ success: true, message: "Produk berhasil diupdate" });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const product = await AffiliateShopProduct.findByPk(id);
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan" });
    }
    await product.destroy();
    return res.json({ success: true, message: "Produk berhasil dihapus" });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const bulkImport = async (req, res) => {
  try {
    const { urls, category } = req.body;
    if (!urls || !Array.isArray(urls) || urls.length === 0) {
      return res.status(400).json({ success: false, message: "URL produk wajib diisi" });
    }

    const results = { imported: 0, failed: 0, details: [] };

    for (const url of urls) {
      if (!url || !url.includes("shopee")) {
        results.failed++;
        results.details.push({ url, status: "failed", message: "URL tidak valid" });
        continue;
      }

      const existing = await AffiliateShopProduct.findOne({ where: { affiliateUrl: url } });
      if (existing) {
        results.details.push({ url, status: "skipped", message: "Produk sudah ada", productId: existing.id });
        continue;
      }

      const crawlResult = await crawlShopeeProduct(url);
      if (!crawlResult.success) {
        results.failed++;
        results.details.push({ url, status: "failed", message: crawlResult.message || "Gagal crawl" });
        continue;
      }

      const data = await AffiliateShopProduct.create({
        title: crawlResult.data.title || "Produk Shopee",
        description: crawlResult.data.description,
        price: crawlResult.data.price,
        priceRaw: crawlResult.data.priceRaw,
        imageUrl: crawlResult.data.imageUrl,
        affiliateUrl: url,
        category: category || "lainnya",
        sortOrder: 0,
        isActive: true,
        crawledAt: new Date(),
      });

      results.imported++;
      results.details.push({ url, status: "imported", message: "Berhasil", productId: data.id, title: data.title });
    }

    return res.json({ success: true, message: `${results.imported} produk berhasil diimport, ${results.failed} gagal`, data: results });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const toggleProductStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const product = await AffiliateShopProduct.findByPk(id);
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan" });
    }
    await product.update({ isActive: !product.isActive });
    return res.json({
      success: true,
      message: `Produk berhasil ${product.isActive ? "diaktifkan" : "dinonaktifkan"}`,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
