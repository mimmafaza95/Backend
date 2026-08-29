import { Op } from "sequelize";
import CompanyInformation from "../../models/CompanyInformation.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Users from "../../models/Users.js";
import VendorPackage from "../../models/VendorPackage.js";
import MemberAttachment from "../../models/MemberAttachment.js";
import InventoryStock from "../../models/InventoryStock.js";
import InventoryItem from "../../models/InventoryItem.js";

export const getMitraList = async (req, res) => {
  try {
    const { page = 1, pageSize = 20 } = req.query;
    const offset = (page - 1) * pageSize;
    const ispId = req.userId;

    const { rows, count } = await CompanyInformation.findAndCountAll({
      where: { ispId },
      offset,
      limit: Number(pageSize),
      order: [["createdAt", "DESC"]],
      raw: true,
    });

    const enriched = await Promise.all(
      rows.map(async (r) => {
        const memberCount = r.userId
          ? await Member.count({
              include: {
                model: Vendor,
                where: { userId: r.userId },
                required: true,
              },
            })
          : 0;
        return { ...r, memberCount };
      })
    );

    return res.json({
      success: true,
      data: { rows: enriched, count },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const getMitraDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const ispId = req.userId;

    const company = await CompanyInformation.findOne({
      where: { id, ispId },
      raw: true,
    });
    if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });

    const memberCount = company.userId
      ? await Member.count({
          include: {
            model: Vendor,
            where: { userId: company.userId },
            required: true,
          },
        })
      : 0;

    return res.json({
      success: true,
      data: { ...company, memberCount },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const getMitraStats = async (req, res) => {
  try {
    const { id } = req.params;
    const ispId = req.userId;

    const company = await CompanyInformation.findOne({
      where: { id, ispId },
    });
    if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });

    const memberCount = company.userId
      ? await Member.count({
          include: {
            model: Vendor,
            where: { userId: company.userId },
            required: true,
          },
        })
      : 0;

    const totalRevenue = company.userId
      ? await HistoryPayment.sum("total_amount", {
          where: {
            status: "SUCCESS",
            "$vendor.userId$": company.userId,
          },
          include: {
            model: Vendor,
            attributes: [],
            required: true,
          },
        })
      : 0;

    const recentPayments = company.userId
      ? await HistoryPayment.findAll({
          attributes: ["id", "invoiceNo", "total_amount", "status", "createdAt"],
          where: {
            "$vendor.userId$": company.userId,
          },
          include: {
            model: Vendor,
            attributes: ["name"],
            required: true,
          },
          order: [["createdAt", "DESC"]],
          limit: 5,
          raw: true,
          nest: true,
        })
      : [];

    return res.json({
      success: true,
      data: {
        memberCount,
        totalRevenue: totalRevenue || 0,
        recentPayments,
      },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const getMitraCustomers = async (req, res) => {
  try {
    const { id } = req.params;
    const { page = 1, pageSize = 20 } = req.query;
    const offset = (page - 1) * pageSize;
    const ispId = req.userId;

    const company = await CompanyInformation.findOne({
      where: { id, ispId },
    });
    if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });

    const { rows, count } = await Member.findAndCountAll({
      include: [
        {
          model: Vendor,
          where: { userId: company.userId },
          required: true,
        },
        {
          model: Users,
          attributes: ["id", "name", "email"],
        },
        {
          model: VendorPackage,
        },
      ],
      offset,
      limit: Number(pageSize),
      order: [["createdAt", "DESC"]],
    });

    return res.json({
      success: true,
      data: { rows, count },
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

const buildCustomerRows = async (rows) => {
  const vendorUserIds = [...new Set(rows.map((m) => m.vendor?.userId).filter(Boolean))];
  let routerByUser = {};
  if (vendorUserIds.length) {
    const routers = await VendorMikrotik.findAll({
      where: { userId: { [Op.in]: vendorUserIds } },
      attributes: ["id", "name", "userId"],
      raw: true,
    });
    routers.forEach((r) => { routerByUser[r.userId] = { id: r.id, name: r.name }; });
  }
  return rows.map((m) => {
    const plain = m.get ? m.get({ plain: true }) : m;
    const vendor = plain.vendor || {};
    const ownRouter = routerByUser[vendor.userId] || {};
    const routerId = vendor.vendorMikrotikId || ownRouter.id || null;
    const currentStock = plain.inventory_stock || plain.inventory_stocks?.[0] || null;
    return {
      ...plain,
      mikrotikSelect: routerId,
      routerName: vendor.name || ownRouter.name || null,
      inventoryItemId: currentStock?.itemId ?? null,
      inventoryStockId: currentStock?.id ?? null,
      inventoryItem: currentStock?.inventory_item ?? null,
    };
  });
};

export const getOwnCustomerDetail = async (req, res) => {
  try {
    const ispId = req.userId;
    const id = req.params.id;
    const vendorIds = await (async () => {
      const companies = await CompanyInformation.findAll({
        where: { ispId },
        attributes: ["userId"],
        raw: true,
      });
      const ownerIds = [ispId, ...companies.map((c) => c.userId).filter(Boolean)];
      const vendors = await Vendor.findAll({ where: { userId: { [Op.in]: ownerIds } }, attributes: ["id"], raw: true });
      return vendors.map((v) => v.id);
    })();
    if (!vendorIds.length) return res.json({ success: false, message: "Pelanggan tidak ditemukan" });

    const member = await Member.findOne({
      where: { id, vendorId: { [Op.in]: vendorIds } },
      include: [
        { model: Users, attributes: ["id", "name", "email", "imageProfile"], required: false },
        { model: VendorPackage, required: false },
        { model: MemberAttachment, required: false },
        { model: Vendor, as: "vendor", required: false, attributes: ["id", "name", "vendorMikrotikId", "userId"] },
        { model: InventoryStock, include: [{ model: InventoryItem }], required: false },
      ],
    });
    if (!member) return res.json({ success: false, message: "Pelanggan tidak ditemukan" });

    const mapped = await buildCustomerRows([member]);
    return res.json({ success: true, data: mapped[0] || null });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const getOwnCustomers = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 20,
      search,
      sortKey = "createdAt",
      sortOrder = "DESC",
      status,
      memberType,
      vendorPackageId,
      mitraCompanyId,
    } = req.query;
    const offset = (page - 1) * pageSize;
    const userId = req.userId;

    let vendorIds;
    if (mitraCompanyId) {
      const company = await CompanyInformation.findOne({
        where: { id: mitraCompanyId, ispId: userId },
        attributes: ["userId"],
      });
      if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });
      const vendors = await Vendor.findAll({ where: { userId: company.userId }, attributes: ["id"], raw: true });
      vendorIds = vendors.map((v) => v.id);
    } else {
      const companies = await CompanyInformation.findAll({
        where: { ispId: userId },
        attributes: ["userId"],
        raw: true,
      });
      const ownerIds = [userId, ...companies.map((c) => c.userId).filter(Boolean)];
      const vendors = await Vendor.findAll({
        where: { userId: { [Op.in]: ownerIds } },
        attributes: ["id"],
        raw: true,
      });
      vendorIds = vendors.map((v) => v.id);
    }

    if (!vendorIds.length) {
      return res.json({
        success: true,
        data: { rows: [], count: 0 },
        totalMember: 0,
        countActive: 0,
        countIsolir: 0,
        countDisable: 0,
      });
    }

    const where = { vendorId: { [Op.in]: vendorIds } };

    if (search) {
      where[Op.or] = [
        { username: { [Op.like]: `%${search}%` } },
        { whatsappNo: { [Op.like]: `%${search}%` } },
        { "$user.name$": { [Op.like]: `%${search}%` } },
        { "$user.email$": { [Op.like]: `%${search}%` } },
      ];
    }

    if (status !== undefined && status !== "") {
      where.status = Number(status);
    }

    if (memberType) {
      where.memberType = memberType;
    }

    if (vendorPackageId) {
      where.vendorPackageId = vendorPackageId;
    }

    const include = [
      { model: Users, attributes: ["id", "name", "email", "imageProfile"], required: !!search },
      { model: VendorPackage, required: false },
      { model: MemberAttachment, required: false },
      { model: Vendor, as: "vendor", required: false, attributes: ["id", "name", "vendorMikrotikId"] },
    ];

    const order = sortKey.includes(".")
      ? [[sortKey.split(".")[0], sortKey.split(".")[1], sortOrder]]
      : [[sortKey, sortOrder]];

    const { rows, count } = await Member.findAndCountAll({
      where,
      include,
      offset,
      limit: Number(pageSize),
      order,
      distinct: true,
    });

    const mappedRows = await buildCustomerRows(rows);

    const baseCountWhere = { vendorId: { [Op.in]: vendorIds } };
    const countInclude = [{ model: Users, required: false }];

    const [totalMember, countActive, countIsolir, countDisable] = await Promise.all([
      Member.count({ where: baseCountWhere, include: countInclude }),
      Member.count({ where: { ...baseCountWhere, status: 1, isolir: false }, include: countInclude }),
      Member.count({ where: { ...baseCountWhere, status: 1, isolir: true }, include: countInclude }),
      Member.count({ where: { ...baseCountWhere, status: 0 }, include: countInclude }),
    ]);

    return res.json({
      success: true,
      data: { rows: mappedRows, count },
      totalMember,
      countActive,
      countIsolir,
      countDisable,
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};
