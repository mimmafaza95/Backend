import InventoryItem from "../../models/InventoryItem.js";
import InventoryStock from "../../models/InventoryStock.js";
import InventoryMutation from "../../models/InventoryMutation.js";
import ChartOfAccount from "../../models/ChartOfAccount.js";
import { Op, fn, col, Sequelize } from "sequelize";
import CompanyInformation from "../../models/CompanyInformation.js";
import Users from "../../models/Users.js";
import JournalVoucher from "../../models/JournalVoucher.js";
import JournalVoucherDetail from "../../models/JournalVoucherDetail.js";
import { generateJournalNumber, decryptData } from "../../helper/HelperAll.js";
import { DateTime } from "luxon";
import db from "../../config/database.js";
import Vendor from "../../models/Vendor.js";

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
        {
          model: InventoryStock,
          as: "stocks",
          attributes: ["id", "status", "quantity", "buyPrice"],
        },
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
    const { page = 1, pageSize = 10, startDate, endDate } = req.query;
    const offset = (page - 1) * pageSize;

    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });

    const where = { companyId: company.id };
    if (startDate && endDate) {
      where.createdAt = {
        [Op.between]: [
          DateTime.fromISO(startDate).startOf("day").toJSDate(),
          DateTime.fromISO(endDate).endOf("day").toJSDate(),
        ],
      };
    }

    // We need to count distinct groups
    const totalCount = await InventoryMutation.count({
      where,
      distinct: true,
      col: "batchId",
    });

    const mutations = await InventoryMutation.findAll({
      where,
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
  const { itemId, items, description, condition, totalCost, coaCreditId } =
    req.body;
  const t = await db.transaction();

  try {
    if (!items || !Array.isArray(items)) {
      await t.rollback();
      return res.status(400).json({
        success: false,
        message: "Data items tidak valid atau kosong",
      });
    }

    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
      transaction: t,
    });

    if (!company) {
      await t.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Perusahaan tidak ditemukan" });
    }

    const inventoryItem = await InventoryItem.findByPk(itemId, {
      transaction: t,
    });
    if (!inventoryItem) {
      await t.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Barang tidak ditemukan" });
    }

    const batchId = `BATCH-${Date.now()}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`;
    const isQtyMode = items.length > 0 && items.every((i) => !i.sn && !i.mac);
    const totalUnits = items.length;
    const unitCost = totalCost > 0 ? parseFloat(totalCost) / totalUnits : 0;

    if (!isQtyMode) {
      // Validate Duplicate SN for Serialized Items
      let incomingSNs = items.map((i) => i.sn).filter((sn) => sn);
      if (incomingSNs.length > 0) {
        const uniqueIncoming = [...new Set(incomingSNs)];
        if (uniqueIncoming.length !== incomingSNs.length) {
          const seen = new Set();
          const internalDuplicates = incomingSNs.filter((sn) => {
            if (seen.has(sn)) return true;
            seen.add(sn);
            return false;
          });
          await t.rollback();
          return res.status(400).json({
            success: false,
            message: `Gagal! Terdapat Serial Number duplikat dalam daftar scan Anda: ${[...new Set(internalDuplicates)].join(", ")}`,
          });
        }

        const existingSNs = await InventoryStock.findAll({
          where: {
            companyId: company.id,
            serialNumber: { [Op.in]: incomingSNs },
          },
          attributes: ["serialNumber"],
          transaction: t,
        });

        if (existingSNs.length > 0) {
          const duplicates = existingSNs.map((s) => s.serialNumber);
          await t.rollback();
          return res.status(400).json({
            success: false,
            message: `Gagal! Serial Number berikut sudah terdaftar di sistem: ${duplicates.join(", ")}`,
            duplicates: duplicates,
          });
        }
      }
    }

    // --- JOURNAL LOGIC ---
    let journalVoucherId = null;
    if (totalCost > 0 && coaCreditId && inventoryItem.coaId) {
      const journalNumber = `JV-${generateJournalNumber()}`;
      const vendor = await Vendor.findOne({
        where: { userId: req.userId },
        transaction: t,
      });

      const journal = await JournalVoucher.create(
        {
          number: journalNumber,
          totalDebit: totalCost,
          totalCredit: totalCost,
          referenceTable: "inventory_mutations",
          usedFor: "inventory_purchase",
          transactionType: "JV",
          transactionTypeName: "Journal Voucher",
          description: description || `Pembelian Stok: ${inventoryItem.name}`,
          transDate: DateTime.now()
            .setZone("Asia/Jakarta")
            .toFormat("yyyy-MM-dd"),
          vendorId: vendor?.id || null,
          userId: req.userId,
        },
        { transaction: t },
      );

      journalVoucherId = journal.id;

      // Debit: Inventory Account (from Item)
      await JournalVoucherDetail.create(
        {
          journalVoucherId: journal.id,
          chartOfAccountId: inventoryItem.coaId,
          amountType: "DEBIT",
          debit: totalCost,
          credit: 0,
          description: `Persediaan: ${inventoryItem.name} (${totalUnits} unit)`,
        },
        { transaction: t },
      );

      // Credit: Payment Source Account
      await JournalVoucherDetail.create(
        {
          journalVoucherId: journal.id,
          chartOfAccountId: coaCreditId,
          amountType: "CREDIT",
          debit: 0,
          credit: totalCost,
          description: `Pembayar: ${inventoryItem.name}`,
        },
        { transaction: t },
      );
    }

    const createdStocks = [];
    const mutations = [];

    if (isQtyMode) {
      const stock = await InventoryStock.create(
        {
          itemId,
          companyId: company.id,
          condition: condition || "new",
          status: "ready",
          quantity: totalUnits,
          buyPrice: unitCost,
        },
        { transaction: t },
      );

      createdStocks.push(stock);
      mutations.push({
        companyId: company.id,
        itemId,
        stockId: stock.id,
        batchId,
        toOwnerId: req.userId,
        type: "purchase",
        description: description || `Input stok baru: ${totalUnits} unit`,
        quantity: totalUnits,
        totalCost: totalCost || 0,
        journalVoucherId,
      });
    } else {
      for (const item of items) {
        const stock = await InventoryStock.create(
          {
            itemId,
            companyId: company.id,
            serialNumber: item.sn || null,
            macAddress: item.mac || null,
            condition: condition || "new",
            status: "ready",
            quantity: 1,
            buyPrice: unitCost,
          },
          { transaction: t },
        );

        createdStocks.push(stock);
        mutations.push({
          companyId: company.id,
          itemId,
          stockId: stock.id,
          batchId,
          toOwnerId: req.userId,
          type: "purchase",
          description:
            description || `Input stok baru (${item.sn || "Tanpa SN"})`,
          quantity: 1,
          totalCost: unitCost,
          journalVoucherId,
        });
      }
    }

    await InventoryMutation.bulkCreate(mutations, { transaction: t });
    await t.commit();

    res.status(201).json({
      success: true,
      message: `${totalUnits} unit stok berhasil ditambahkan${journalVoucherId ? " & terpost ke Jurnal" : ""}`,
      data: createdStocks,
    });
  } catch (error) {
    if (t) await t.rollback();
    console.error("Error in stockIn:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const transferStock = async (req, res) => {
  try {
    const { stockIds, toOwnerId, description, transferQuantities } = req.body;

    if (!stockIds || !Array.isArray(stockIds) || stockIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Pilih setidaknya satu barang untuk ditransfer",
      });
    }

    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });

    const stocks = await InventoryStock.findAll({
      where: {
        id: { [Op.in]: stockIds },
        companyId: company.id,
      },
    });

    if (stocks.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Data stok tidak ditemukan",
      });
    }

    const batchId = `TRANSFER-${Date.now()}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`;
    const mutations = [];

    for (const stock of stocks) {
      const fromOwnerId = stock.ownerId;
      const requestedQty = parseFloat(
        (transferQuantities && transferQuantities[stock.id]) || stock.quantity,
      );

      let recordId = stock.id;

      if (stock.serialNumber || requestedQty >= parseFloat(stock.quantity)) {
        // Serialized or Full Transfer
        await stock.update({ ownerId: toOwnerId || null });
      } else {
        // Partial Transfer (Non-Serial Only)
        // Reduce original
        await stock.update({
          quantity: parseFloat(stock.quantity) - requestedQty,
        });

        // Find or create destination record
        const destinationRecord = await InventoryStock.findOne({
          where: {
            itemId: stock.itemId,
            companyId: company.id,
            ownerId: toOwnerId || null,
            status: stock.status,
            condition: stock.condition,
            serialNumber: null,
          },
        });

        if (destinationRecord) {
          await destinationRecord.increment("quantity", { by: requestedQty });
          recordId = destinationRecord.id;
        } else {
          const newStock = await InventoryStock.create({
            itemId: stock.itemId,
            companyId: company.id,
            ownerId: toOwnerId || null,
            status: stock.status,
            condition: stock.condition,
            serialNumber: null,
            quantity: requestedQty,
          });
          recordId = newStock.id;
        }
      }

      // Create Mutation Log
      mutations.push({
        companyId: company.id,
        itemId: stock.itemId,
        stockId: recordId, // Use destination record ID for the log
        batchId,
        fromOwnerId: fromOwnerId,
        toOwnerId: toOwnerId || null,
        type: "transfer",
        description:
          description ||
          `Transfer ${requestedQty} unit barang ke ${toOwnerId ? "teknisi" : "gudang"}`,
        quantity: requestedQty,
      });
    }

    await InventoryMutation.bulkCreate(mutations);

    res.status(200).json({
      success: true,
      message: `${stocks.length} barang berhasil ditransfer`,
    });
  } catch (error) {
    console.error("Error in transferStock:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getAvailableStocks = async (req, res) => {
  try {
    const { itemId } = req.params;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });

    const stocks = await InventoryStock.findAll({
      where: {
        itemId,
        companyId: company.id,
        ownerId: null,
        status: "ready",
      },
    });

    res.status(200).json({
      success: true,
      data: stocks,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getStockDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
    });

    const stock = await InventoryStock.findOne({
      where: { id, companyId: company.id },
      include: [
        { model: InventoryItem, attributes: ["name", "category", "sku"] },
        { as: "Owner", model: Users, attributes: ["name", "email"] },
      ],
    });

    if (!stock) {
      return res
        .status(404)
        .json({ success: false, message: "Stok tidak ditemukan" });
    }

    const mutations = await InventoryMutation.findAll({
      where: { stockId: id, companyId: company.id },
      include: [
        { as: "FromOwner", model: Users, attributes: ["name"] },
        { as: "ToOwner", model: Users, attributes: ["name"] },
      ],
      order: [["createdAt", "DESC"]],
    });

    res.status(200).json({
      success: true,
      data: {
        stock,
        mutations,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const deployStock = async (req, res) => {
  const t = await db.transaction();
  try {
    const { stockId, memberId, description, deployQuantity } = req.body;

    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
      attributes: ["id"],
      transaction: t,
    });

    const stock = await InventoryStock.findOne({
      where: { id: stockId, companyId: company.id },
      include: [{ model: InventoryItem }],
      transaction: t,
    });

    if (!stock) {
      await t.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Stok tidak ditemukan" });
    }

    const fromOwnerId = stock.ownerId;
    const requestedQty = parseFloat(deployQuantity || stock.quantity);
    const totalValue = parseFloat(stock.buyPrice || 0) * requestedQty;
    let recordId = stock.id;

    if (stock.serialNumber || requestedQty >= parseFloat(stock.quantity)) {
      // Full deploy
      await stock.update(
        {
          ownerId: null,
          memberId: memberId,
          status: "deployed",
        },
        { transaction: t },
      );
    } else {
      // Partial deploy (Quantity mode)
      await stock.update(
        {
          quantity: parseFloat(stock.quantity) - requestedQty,
        },
        { transaction: t },
      );

      // Create new record for deployment
      const deployedRecord = await InventoryStock.create(
        {
          itemId: stock.itemId,
          companyId: company.id,
          ownerId: null,
          memberId: memberId,
          status: "deployed",
          condition: stock.condition,
          serialNumber: null,
          quantity: requestedQty,
          buyPrice: stock.buyPrice,
        },
        { transaction: t },
      );
      recordId = deployedRecord.id;
    }

    // --- JOURNAL LOGIC FOR DEPLOY ---
    let journalVoucherId = null;
    if (totalValue > 0) {
      // 1. Find HPP Account (5-1000)
      const hppAccount = await ChartOfAccount.findOne({
        where: { accountNo: "5-1000" },
        transaction: t,
      });

      // 2. Find Inventory Account (From Item or fallback)
      const invAccount = stock.inventory_item?.coaId;

      if (hppAccount && invAccount) {
        const vendor = await Vendor.findOne({
          where: { userId: req.userId },
          transaction: t,
        });
        const journalNumber = `JV-${generateJournalNumber()}`;

        const journal = await JournalVoucher.create(
          {
            number: journalNumber,
            totalDebit: totalValue,
            totalCredit: totalValue,
            referenceTable: "inventory_mutations",
            usedFor: "inventory_deploy",
            transactionType: "JV",
            transactionTypeName: "Journal Voucher",
            description: `Pemakaian/Pemasangan Perangkat: ${stock.inventory_item?.name} (${requestedQty} unit)`,
            transDate: DateTime.now()
              .setZone("Asia/Jakarta")
              .toFormat("yyyy-MM-dd"),
            vendorId: vendor?.id || null,
            userId: req.userId,
          },
          { transaction: t },
        );

        journalVoucherId = journal.id;

        // Debit: HPP (Expense increases)
        await JournalVoucherDetail.create(
          {
            journalVoucherId: journal.id,
            chartOfAccountId: hppAccount.id,
            amountType: "DEBIT",
            debit: totalValue,
            credit: 0,
            description: `Beban HPP: ${stock.inventory_item?.name}`,
          },
          { transaction: t },
        );

        // Credit: Inventory (Asset decreases)
        await JournalVoucherDetail.create(
          {
            journalVoucherId: journal.id,
            chartOfAccountId: invAccount,
            amountType: "CREDIT",
            debit: 0,
            credit: totalValue,
            description: `Pengurangan Stok: ${stock.inventory_item?.name}`,
          },
          { transaction: t },
        );
      }
    }

    // Create Mutation Log
    await InventoryMutation.create(
      {
        companyId: company.id,
        itemId: stock.itemId,
        stockId: recordId,
        fromOwnerId: fromOwnerId,
        type: "deploy",
        description:
          description ||
          `Pemasangan perangkat (${requestedQty} unit) ke pelanggan`,
        quantity: requestedQty,
        totalCost: totalValue,
        journalVoucherId,
      },
      { transaction: t },
    );

    await t.commit();
    res.status(200).json({
      success: true,
      message: `Barang berhasil terpasang${journalVoucherId ? " & terpost ke Jurnal" : ""}`,
    });
  } catch (error) {
    if (t) await t.rollback();
    res.status(500).json({ success: false, message: error.message });
  }
};
