import { Op } from "sequelize";
import bcrypt from "bcryptjs";
import CompanyInformation from "../../models/CompanyInformation.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import VendorOdp from "../../models/vendorOdp.js";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Users from "../../models/Users.js";
import VendorPackage from "../../models/VendorPackage.js";
import MemberAttachment from "../../models/MemberAttachment.js";
import InventoryStock from "../../models/InventoryStock.js";
import InventoryItem from "../../models/InventoryItem.js";
import UserPermissions from "../../models/UserPermissions.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import CompanySetting from "../../models/CompanySetting.js";
import CompanyAttachment from "../../models/CompanyAttachment.js";
import { listPermission } from "../../config/listPermission.js";
import { generateCodeCustomer } from "../../helper/HelperAll.js";
import { uploadToGallery } from "../../helper/GalleryHelper.js";

function normalizeWhatsApp(no) {
  if (!no) return no;
  let cleaned = String(no).replace(/[^0-9]/g, "");
  if (cleaned.startsWith("62")) cleaned = "0" + cleaned.slice(2);
  return cleaned;
}

const toBool = (val) => val === true || val === "true" || val === 1 || val === "1";

const toNumOrNull = (val) => {
  if (val === undefined || val === null || val === "") return null;
  const n = Number(val);
  return Number.isNaN(n) ? null : n;
};

const parseDocumentList = (body) => {
  const documentList = [];
  Object.keys(body).forEach((key) => {
    const match = key.match(/^documentList\[(\d+)\]\[(.+)\]$/);
    if (match) {
      const index = parseInt(match[1], 10);
      if (!documentList[index]) documentList[index] = {};
      documentList[index][match[2]] = body[key];
    }
  });
  return documentList;
};

const docIndex = (key) => {
  const m = key.match(/\[(\d+)\]/);
  return m ? parseInt(m[1], 10) : 0;
};

async function resolveImageHome(req, fallback) {
  if (req.files?.imageHomeFile) {
    const uploads = await uploadToGallery(
      req.files.imageHomeFile.tempFilePath,
      req.files.imageHomeFile.name,
    );
    if (uploads.success) return uploads.url;
  }
  const imageHome = req.body?.imageHome;
  if (typeof imageHome === "string" && imageHome.startsWith("http")) return imageHome;
  return fallback ?? null;
}

async function resolveVendorLogo(req, fallback) {
  if (req.files?.vendorLogoFile) {
    const uploads = await uploadToGallery(
      req.files.vendorLogoFile.tempFilePath,
      req.files.vendorLogoFile.name,
      req.files.vendorLogoFile.mimetype,
    );
    if (uploads.success) return uploads.url;
  }
  const vendorLogo = req.body?.vendorLogo;
  if (typeof vendorLogo === "string" && vendorLogo.startsWith("http")) return vendorLogo;
  return fallback ?? null;
}

async function upsertCompanySetting(companyInformationId, body, imageHome) {
  const settingData = {
    billingDate: toNumOrNull(body.billingDate) ?? 15,
    billingType: body.billingType || "fixed",
    dueDateInterval: toNumOrNull(body.dueDateInterval) ?? 5,
    isolirInterval: toNumOrNull(body.isolirInterval) ?? 3,
    createInvoice: toBool(body.createInvoice),
    uniqueCodes: toNumOrNull(body.uniqueCodes),
    autoSuspend: toBool(body.autoSuspend),
    mikrotikId: toNumOrNull(body.mikrotikId),
    memberType: body.memberType || "ppoe",
    vendorPackageId: toNumOrNull(body.vendorPackageId),
    price: toNumOrNull(body.price) ?? 0,
    username: body.username || null,
    accountPassword: body.accountPassword || null,
    profile: body.profile || null,
    vendorRegionId: toNumOrNull(body.vendorRegionId),
    vendorOdpId: toNumOrNull(body.vendorOdpId),
    odpPort: body.odpPort || null,
    taxable: toBool(body.taxable),
    inclusiveTax: toBool(body.inclusiveTax),
    taxMasterId: toBool(body.taxable) ? toNumOrNull(body.taxMasterId) : null,
    discountMasterId: toNumOrNull(body.discountMasterId),
    installationFee: toNumOrNull(body.installationFee) ?? 0,
    coaAccountId: toNumOrNull(body.coaAccountId),
    inventoryItemId: toNumOrNull(body.inventoryItemId),
    inventoryStockId: toNumOrNull(body.inventoryStockId),
    nik: body.nik || null,
    customerType: body.customerType || "bisnis",
    registeredDate: body.registeredDate || null,
    installationDate: body.installationDate || null,
    imageHome: imageHome ?? null,
  };

  const existing = await CompanySetting.findOne({ where: { companyInformationId } });
  if (existing) {
    await existing.update(settingData);
    return existing;
  }
  return CompanySetting.create({ companyInformationId, ...settingData });
}

async function syncCompanyAttachments(companyInformationId, req) {
  const files = req.files || {};
  const docFiles = Object.keys(files)
    .filter((key) => key.startsWith("documentList"))
    .sort((a, b) => docIndex(a) - docIndex(b))
    .map((key) => files[key]);
  const documentListData = parseDocumentList(req.body);

  await CompanyAttachment.destroy({ where: { companyInformationId } });

  for (let i = 0; i < docFiles.length; i++) {
    const file = docFiles[i];
    if (!file) continue;
    const uploadFiles = await uploadToGallery(file.tempFilePath, file.name);
    if (uploadFiles.success) {
      await CompanyAttachment.create({
        companyInformationId,
        imagePath: uploadFiles.url,
        fileName: file.name,
        fileSize: documentListData[i]?.fileSize || null,
        previewDocumentType: documentListData[i]?.previewDocumentType || null,
      });
    }
  }

  for (let i = 0; i < documentListData.length; i++) {
    const meta = documentListData[i];
    if (meta?.image && typeof meta.image === "string" && meta.image.startsWith("http") && !docFiles[i]) {
      await CompanyAttachment.create({
        companyInformationId,
        imagePath: meta.image,
        fileName: meta.fileName || "document",
        fileSize: meta.fileSize || "0",
        previewDocumentType: meta.previewDocumentType || "image",
      });
    }
  }
}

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

    const companyRecord = await CompanyInformation.findOne({
      where: { id, ispId },
      include: [
        { model: CompanySetting, as: "setting", required: false },
        { model: CompanyAttachment, as: "attachments", required: false },
      ],
    });
    if (!companyRecord) return res.json({ success: false, message: "Mitra tidak ditemukan" });

    const company = companyRecord.get({ plain: true });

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

export const createMitra = async (req, res) => {
  try {
    const ispId = req.userId;
    const { name, email, whatsappNo, password, address, status, timeZone } = req.body;

    const validateData = [];
    if (!name) validateData.push({ path: "name", message: "Nama mitra wajib diisi" });
    if (!email) validateData.push({ path: "email", message: "Email wajib diisi" });
    if (!whatsappNo) validateData.push({ path: "whatsappNo", message: "Nomor WhatsApp wajib diisi" });
    if (!password) validateData.push({ path: "password", message: "Password wajib diisi" });

    if (email) {
      const existingUser = await Users.findOne({ where: { email } });
      if (existingUser) validateData.push({ path: "email", message: "Email sudah terdaftar" });
    }

    if (validateData.length > 0) {
      return res.status(400).json({ success: false, message: "SequelizeValidationError", error: validateData });
    }

    const normalizedWA = normalizeWhatsApp(whatsappNo);
    const existingCompany = await CompanyInformation.findOne({ where: { whatsappNo: normalizedWA } });
    if (existingCompany) {
      return res.status(400).json({
        success: false,
        message: "Nomor WhatsApp sudah terdaftar",
        error: [{ path: "whatsappNo", message: "Nomor WhatsApp sudah terdaftar" }],
      });
    }

    const salt = await bcrypt.genSalt();
    const vendorCode = generateCodeCustomer(5);

    const userCreate = await Users.create({
      name,
      email,
      password: await bcrypt.hash(password, salt),
      role: "vendor",
      roleName: "Full Admin",
      referralCode: vendorCode,
    });

    await UserPermissions.create({
      name: listPermission.toString(),
      userId: userCreate.id,
    });

    await RekeningVendor.create({
      balance: 0,
      vendorPaymentType: "default",
      userId: userCreate.id,
    });

    const company = await CompanyInformation.create({
      userId: userCreate.id,
      ispId,
      name,
      email,
      vendorCode,
      whatsappNo: normalizedWA,
      address: (address && String(address).trim()) || "-",
      timeZone: timeZone || "Asia/Jakarta",
      vendorLogo: await resolveVendorLogo(req, null),
      status: status !== undefined && status !== null && status !== "" ? Number(status) : 1,
    });

    const imageHomeUrl = await resolveImageHome(req, null);
    await upsertCompanySetting(company.id, req.body, imageHomeUrl);
    await syncCompanyAttachments(company.id, req);

    return res.json({ success: true, message: "Mitra berhasil ditambahkan", data: company });
  } catch (error) {
    const msg = error?.errors?.[0]?.message || error.message || "Gagal menambahkan mitra";
    return res.status(400).json({ success: false, message: msg });
  }
};

export const updateMitra = async (req, res) => {
  try {
    const ispId = req.userId;
    const id = req.params.id;
    const { name, email, whatsappNo, password, address, status, timeZone } = req.body;

    const company = await CompanyInformation.findOne({ where: { id, ispId } });
    if (!company) {
      return res.status(404).json({ success: false, message: "Mitra tidak ditemukan" });
    }

    const validateData = [];
    if (!name) validateData.push({ path: "name", message: "Nama mitra wajib diisi" });
    if (!email) validateData.push({ path: "email", message: "Email wajib diisi" });
    if (!whatsappNo) validateData.push({ path: "whatsappNo", message: "Nomor WhatsApp wajib diisi" });

    if (email) {
      const emailWhere = { email };
      if (company.userId) emailWhere.id = { [Op.not]: company.userId };
      const existingUser = await Users.findOne({ where: emailWhere });
      if (existingUser) validateData.push({ path: "email", message: "Email sudah terdaftar" });
    }

    if (validateData.length > 0) {
      return res.status(400).json({ success: false, message: "SequelizeValidationError", error: validateData });
    }

    await company.update({
      name,
      email,
      whatsappNo: normalizeWhatsApp(whatsappNo),
      address: (address && String(address).trim()) || "-",
      timeZone: timeZone || company.timeZone || "Asia/Jakarta",
      vendorLogo: await resolveVendorLogo(req, company.vendorLogo),
      status: status !== undefined && status !== null && status !== "" ? Number(status) : company.status,
    });

    if (company.userId) {
      const userUpdate = { name, email };
      if (password) {
        const salt = await bcrypt.genSalt();
        userUpdate.password = await bcrypt.hash(password, salt);
      }
      await Users.update(userUpdate, { where: { id: company.userId } });
    }

    const existingSetting = await CompanySetting.findOne({ where: { companyInformationId: company.id } });
    const imageHomeUrl = await resolveImageHome(req, existingSetting?.imageHome || null);
    await upsertCompanySetting(company.id, req.body, imageHomeUrl);
    await syncCompanyAttachments(company.id, req);

    return res.json({ success: true, message: "Mitra berhasil diperbarui", data: company });
  } catch (error) {
    const msg = error?.errors?.[0]?.message || error.message || "Gagal memperbarui mitra";
    return res.status(400).json({ success: false, message: msg });
  }
};

export const deleteMitra = async (req, res) => {
  try {
    const ispId = req.userId;
    const id = req.params.id;
    const deleteAccount = req.query?.["deleteAccount"] == "true";

    const company = await CompanyInformation.findOne({ where: { id, ispId } });
    if (!company) {
      return res.status(404).json({ success: false, message: "Mitra tidak ditemukan" });
    }

    if (company.userId === ispId) {
      return res.status(400).json({ success: false, message: "Tidak dapat menghapus mitra milik sendiri" });
    }

    if (deleteAccount && company.userId) {
      const vendors = await Vendor.findAll({
        where: { userId: company.userId },
        attributes: ["id"],
        raw: true,
      });
      const vendorIds = vendors.map((v) => v.id);
      if (vendorIds.length) {
        const memberCount = await Member.count({ where: { vendorId: { [Op.in]: vendorIds } } });
        if (memberCount > 0) {
          return res.status(400).json({
            success: false,
            message: "Mitra masih memiliki pelanggan, hapus pelanggan terlebih dahulu",
          });
        }
      }
      await Users.destroy({ where: { id: company.userId } });
    }

    await CompanyInformation.destroy({ where: { id: company.id } });

    return res.json({ success: true, message: "Mitra berhasil dihapus" });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal menghapus mitra",
    });
  }
};

export const getIspOdpList = async (req, res) => {
  try {
    const ispId = req.userId;
    const { type } = req.query;

    const companies = await CompanyInformation.findAll({
      where: { ispId },
      attributes: ["userId"],
      raw: true,
    });
    const ownerIds = [ispId, ...companies.map((c) => c.userId).filter(Boolean)];

    const routers = await VendorMikrotik.findAll({
      where: { userId: { [Op.in]: ownerIds } },
      attributes: ["id"],
      raw: true,
    });
    const routerIds = routers.map((r) => r.id);

    const where = { vendorMikrotikId: { [Op.in]: routerIds.length ? routerIds : [0] } };
    if (type) where.type = type;

    const rows = await VendorOdp.findAll({
      where,
      order: [["createdAt", "DESC"]],
    });

    return res.json({ success: true, data: { rows, count: rows.length } });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};
