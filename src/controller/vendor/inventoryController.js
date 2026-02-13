import InventoryItem from "../../models/InventoryItem.js";
import InventoryStock from "../../models/InventoryStock.js";
import InventoryMutation from "../../models/InventoryMutation.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import { Op, fn, col, Sequelize } from "sequelize";
import CompanyInformation from "../../models/CompanyInformation.js";

export const getItems = async (req, res) => {
  try {
    const { search, page = 1, pageSize = 10 } = req.query;
    const offset = (page - 1) * pageSize;

    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });

    const where = { companyId: company.id };
    if (search) {
      where.name = { [Op.like]: `%${search}%` };
    }

    const { count, rows } = await InventoryItem.findAndCountAll({
      where,
      include: [
        { model: ChartOfAccount, attributes: ["accountNo", "accountName"] },
        { model: InventoryStock, as: "stocks", attributes: ["id", "status"] },
      ],
      limit: parseInt(pageSize),
      offset: parseInt(offset),
      order: [["createdAt", "DESC"]],
    });

    res.status(200).json({
      success: true,
      data: { rows, count },
      message: "Data items berhasil diambil",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const createItem = async (req, res) => {
  try {
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });
    const data = { ...req.body, companyId: company.id };
    const item = await InventoryItem.create(data);
    res.status(201).json({
      success: true,
      data: item,
      message: "Item berhasil dibuat",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getTechnicianStock = async (req, res) => {
  try {
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });
    const stocks = await InventoryStock.findAll({
      where: {
        companyId: company.id,
        ownerId: { [Op.not]: null },
      },
      include: [
        { model: InventoryItem, attributes: ["name", "category"] },
        {
          as: "Owner",
          model: InventoryStock.associations.Owner.target,
          attributes: ["name", "email"],
        },
      ],
    });

    res.status(200).json({
      success: true,
      data: stocks,
      message: "Data stok teknisi berhasil diambil",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getMutations = async (req, res) => {
  try {
    const { page = 1, pageSize = 10 } = req.query;
    const offset = (page - 1) * pageSize;

    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });

    // We need to count distinct groups
    const totalCount = await InventoryMutation.count({
      where: { companyId: company.id },
      distinct: true,
      col: "batchId",
    });

    const mutations = await InventoryMutation.findAll({
      where: { companyId: company.id },
      attributes: [
        "batchId",
        "type",
        "description",
        "createdAt",
        [
          Sequelize.fn("COUNT", Sequelize.col("inventory_mutations.id")),
          "totalUnits",
        ],
      ],
      include: [{ model: InventoryItem, attributes: ["name"] }],
      group: [
        "batchId",
        "type",
        "description",
        "createdAt",
        "inventory_item.id",
      ],
      order: [["createdAt", "DESC"]],
      limit: parseInt(pageSize),
      offset: parseInt(offset),
      subQuery: false,
    });

    res.status(200).json({
      success: true,
      data: { rows: mutations, count: totalCount },
      message: "Data mutasi berhasil diambil",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateItem = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });
    const item = await InventoryItem.findOne({
      where: { id, companyId: company.id },
    });
    if (!item)
      return res
        .status(404)
        .json({ success: false, message: "Item tidak ditemukan" });

    await item.update(req.body);
    res.status(200).json({
      success: true,
      data: item,
      message: "Item berhasil diperbarui",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteItem = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });
    const item = await InventoryItem.findOne({
      where: { id, companyId: company.id },
    });
    if (!item)
      return res
        .status(404)
        .json({ success: false, message: "Item tidak ditemukan" });

    await item.destroy();
    res.status(200).json({
      success: true,
      message: "Item berhasil dihapus",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const stockIn = async (req, res) => {
  try {
    const { itemId, items, description } = req.body;

    if (!items || !Array.isArray(items)) {
      return res.status(400).json({
        success: false,
        message: "Data items tidak valid atau kosong",
      });
    }

    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });

    if (!company)
      return res
        .status(404)
        .json({ success: false, message: "Perusahaan tidak ditemukan" });

    const inventoryItem = await InventoryItem.findByPk(itemId);
    if (!inventoryItem)
      return res
        .status(404)
        .json({ success: false, message: "Barang tidak ditemukan" });

    const createdStocks = [];
    const mutations = [];
    const batchId = `BATCH-${Date.now()}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`;

    for (const item of items) {
      // Create Stock Physical Unit
      const stock = await InventoryStock.create({
        itemId,
        companyId: company.id,
        serialNumber: item.sn || null,
        macAddress: item.mac || null,
        condition: "new",
        status: "ready",
      });

      createdStocks.push(stock);

      // Create Mutation Log
      mutations.push({
        companyId: company.id,
        itemId,
        stockId: stock.id,
        batchId, // Link multiple mutations together
        toOwnerId: req.userId,
        type: "purchase",
        description:
          description || `Input stok baru (${item.sn || "Tanpa SN"})`,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    await InventoryMutation.bulkCreate(mutations);

    res.status(201).json({
      success: true,
      message: `${items.length} unit stok berhasil ditambahkan`,
      data: createdStocks,
    });
  } catch (error) {
    console.error("Error in stockIn:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};
