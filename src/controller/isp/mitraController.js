import { Op, Sequelize } from "sequelize";
import { DateTime } from "luxon";
import xlsx from "xlsx";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import CompanyInformation from "../../models/CompanyInformation.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import VendorOdp from "../../models/vendorOdp.js";
import Member from "../../models/Member.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import Users from "../../models/Users.js";
import VendorPackage from "../../models/VendorPackage.js";
import MemberAttachment from "../../models/MemberAttachment.js";
import VendorRegion from "../../models/VendorRegion.js";
import UserPermissions from "../../models/UserPermissions.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import CompanySetting from "../../models/CompanySetting.js";
import { syncInstallationFeeJournal } from "./memberController.js";
import TaxMasters from "../../models/TaxModule.js";
import DiscountMasters from "../../models/DiscountMasters.js";
import CompanyAttachment from "../../models/CompanyAttachment.js";
import { listPermissionIsp } from "../../config/listPermissionIsp.js";
import { generateCodeCustomer, encryptSession } from "../../helper/HelperAll.js";
import { parseExcelFile } from "../../helper/ExcelHelper.js";
import { uploadToGallery } from "../../helper/GalleryHelper.js";
import { isIspOwner, resolveOwnerIds, resolveVendorIds } from "../../helper/ispScope.js";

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

async function createMitraDefaultMember(vendorId, userId, vendorCode, body = {}) {
  const existing = await Member.findOne({ where: { vendorId, isMitraDefault: true } });
  if (existing) return existing;
  return Member.create({
    username: body.username || vendorCode,
    password: body.accountPassword || null,
    profile: body.profile || null,
    memberType: body.memberType || "ppoe",
    vendorPackageId: body.vendorPackageId ? Number(body.vendorPackageId) : null,
    price: body.price ? Number(body.price) : 0,
    vendorRegionId: body.vendorRegionId ? Number(body.vendorRegionId) : null,
    billingDate: body.billingDate || "15",
    billingType: body.billingType || "fixed",
    dueDateInterval: Number(body.dueDateInterval) || 5,
    isolirInterval: body.isolirInterval != null ? Number(body.isolirInterval) : 3,
    createInvoice: body.createInvoice === undefined ? true : toBool(body.createInvoice),
    autoSuspend: toBool(body.autoSuspend),
    useRadius: toBool(body.useRadius),
    vendorId,
    userId,
    customerCode: Math.floor(Math.random() * 9000000000) + 1000000000,
    status: body.status !== undefined && body.status !== null && body.status !== "" ? Number(body.status) : 1,
    isConnected: false,
    isMitraDefault: true,
  });
}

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

async function findOrCreateMikrotikClone(source, userId) {
  const existing = await VendorMikrotik.findOne({
    where: { userId, sourceMikrotikId: source.id },
  });
  if (existing) return existing;
  return VendorMikrotik.create({
    name: source.name,
    host: source.host,
    ip: source.ip,
    port: source.port,
    username: source.username,
    password: source.password,
    usernameVpn: source.usernameVpn,
    passwordVpn: source.passwordVpn,
    dstPort: source.dstPort,
    isActive: source.isActive,
    accessType: source.accessType,
    model: source.model,
    host_remote_router: source.host_remote_router,
    latitude: source.latitude,
    longitude: source.longitude,
    userId,
    sourceMikrotikId: source.id,
  });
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
  const documentListData = Array.isArray(req.body?.documentList)
    ? req.body.documentList
    : parseDocumentList(req.body);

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
    const {
      page = 1,
      pageSize = 20,
      search = null,
      status = null,
      suspend = null,
      isolir = null,
      billingDate = null,
      mikrotikId = null,
      memberType = null,
      vendorPackageId = null,
      vendorRegionId = null,
    } = req.query;
    const offset = (page - 1) * pageSize;
    const ispId = req.userId;

    const where = { ispId };
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
        { whatsappNo: { [Op.like]: `%${search}%` } },
        { vendorCode: { [Op.like]: `%${search}%` } },
      ];
    }
    // Filter berbasis konfigurasi mitra (CompanySetting)
    const hasSettingFilter = billingDate || memberType || vendorPackageId || vendorRegionId || mikrotikId;
    if (hasSettingFilter) {
      const settingWhere = {};
      if (billingDate) {
        if (typeof billingDate === "string" && billingDate.includes("_")) {
          const [start, end] = billingDate.split("_").map(Number);
          settingWhere.billingDate = start <= end
            ? { [Op.between]: [start, end] }
            : { [Op.or]: [{ [Op.gte]: start }, { [Op.lte]: end }] };
        } else {
          settingWhere.billingDate = Number(billingDate);
        }
      }
      if (memberType) settingWhere.memberType = memberType;
      if (vendorPackageId) {
        const pkgIds = String(vendorPackageId).split(",").map(Number).filter(Boolean);
        settingWhere.vendorPackageId = { [Op.in]: pkgIds.length ? pkgIds : [0] };
      }
      if (vendorRegionId) {
        const regionIds = String(vendorRegionId).split(",").map(Number).filter(Boolean);
        settingWhere.vendorRegionId = { [Op.in]: regionIds.length ? regionIds : [0] };
      }
      if (mikrotikId) settingWhere.mikrotikId = Number(mikrotikId);
      const matchedSettings = await CompanySetting.findAll({ where: settingWhere, attributes: ["companyInformationId"], raw: true });
      const matchedCompanyIds = [...new Set(matchedSettings.map((s) => s.companyInformationId))].filter(Boolean);
      where.id = matchedCompanyIds.length ? { [Op.in]: matchedCompanyIds } : 0;
    }

    // Filter berbasis status/isolir (member default mitra)
    const hasStatusFilter = (status !== null && status !== undefined && status !== "")
      || (suspend !== null && suspend !== undefined && suspend !== "")
      || (isolir !== null && isolir !== undefined && isolir !== "");
    if (hasStatusFilter) {
      const memberWhere = { isMitraDefault: true };
      if (status !== null && status !== undefined && status !== "") {
        memberWhere.status = Number(status);
      }
      if (suspend !== null && suspend !== undefined && suspend !== "") {
        memberWhere.status = toBool(suspend) ? 0 : 1;
      }
      if (isolir !== null && isolir !== undefined && isolir !== "") {
        memberWhere.isolir = toBool(isolir);
      }
      const mrows = await Member.findAll({ where: memberWhere, attributes: ["vendorId"], raw: true });
      const matchedVendorIds = [...new Set(mrows.map((r) => r.vendorId))].filter(Boolean);
      const matchedVendors = matchedVendorIds.length
        ? await Vendor.findAll({ where: { id: { [Op.in]: matchedVendorIds } }, attributes: ["userId"], raw: true })
        : [];
      const matchedUserIds = [...new Set(matchedVendors.map((v) => v.userId))].filter(Boolean);
      where.userId = matchedUserIds.length ? { [Op.in]: matchedUserIds } : 0;
    }

    const { rows, count } = await CompanyInformation.findAndCountAll({
      where,
      offset,
      limit: Number(pageSize),
      order: [["createdAt", "DESC"]],
      raw: true,
    });

    const mitraUserIds = (
      await CompanyInformation.findAll({ where: { ispId }, attributes: ["userId"], raw: true })
    ).map((c) => c.userId).filter(Boolean);
    const countInclude = { model: Vendor, where: { userId: { [Op.in]: mitraUserIds.length ? mitraUserIds : [0] } }, required: true };
    const [countActive, countInactive, countIsolir] = await Promise.all([
      Member.count({ where: { isMitraDefault: true, status: 1, isolir: { [Op.not]: true } }, include: countInclude }),
      Member.count({ where: { isMitraDefault: true, status: 0 }, include: countInclude }),
      Member.count({ where: { isMitraDefault: true, isolir: true }, include: countInclude }),
    ]);
    const countSuspend = countInactive;

    // isConnected per mitra: punya minimal 1 pelanggan dengan sesi terhubung
    // (sama seperti halaman pelanggan) — dihitung untuk baris halaman ini saja.
    const pageUserIds = [...new Set(rows.map((r) => r.userId).filter(Boolean))];
    const connectedUserIds = new Set();
    if (pageUserIds.length) {
      const pageVendors = await Vendor.findAll({
        where: { userId: { [Op.in]: pageUserIds } },
        attributes: ["id", "userId"],
        raw: true,
      });
      const vendorUserMap = new Map(pageVendors.map((v) => [v.id, v.userId]));
      const vendorIds = [...vendorUserMap.keys()];
      if (vendorIds.length) {
        const connectedVendorRows = await Member.findAll({
          attributes: ["vendorId"],
          where: {
            isConnected: true,
            vendorId: { [Op.in]: vendorIds },
          },
          group: ["vendorId"],
          raw: true,
        });
        connectedVendorRows.forEach((r) =>
          connectedUserIds.add(vendorUserMap.get(r.vendorId)),
        );
      }
    }

    const enriched = await Promise.all(
      rows.map(async (r) => {
        let memberCount = 0;
        let dm = null;
        let setting = null;
        if (r.userId) {
          memberCount = await Member.count({
            where: { isMitraDefault: { [Op.not]: true } },
            include: {
              model: Vendor,
              where: { userId: r.userId },
              required: true,
            },
          });
          const defMember = await Member.findOne({
            where: { isMitraDefault: true },
            include: [
              { model: Vendor, where: { userId: r.userId }, required: true, attributes: ["id", "name", "vendorMikrotikId"] },
            ],
            order: [["id", "ASC"]],
          });
          if (defMember) dm = defMember.get({ plain: true });
          setting = await CompanySetting.findOne({ where: { companyInformationId: r.id }, raw: true });
        }
        const packageId = setting?.vendorPackageId || dm?.vendorPackageId || null;
        const pkg = packageId
          ? await VendorPackage.findByPk(packageId, { attributes: ["id", "name", "price"] })
          : null;
        const mikrotikId = setting?.mikrotikId || dm?.vendor?.vendorMikrotikId || null;
        const mikrotik = mikrotikId
          ? await VendorMikrotik.findByPk(mikrotikId, { attributes: ["id", "name"] })
          : null;
        return {
          ...r,
          status: dm ? Number(dm.status) : r.status,
          isolir: dm ? !!dm.isolir : false,
          isConnected: r.userId ? connectedUserIds.has(r.userId) : false,
          memberCount,
          memberType: setting?.memberType || dm?.memberType || null,
          username: dm?.username || null,
          password: dm?.password || null,
          customerCode: dm?.customerCode || null,
          profile: dm?.profile || null,
          billingDate: setting?.billingDate ?? dm?.billingDate ?? null,
          price: setting?.price ?? dm?.price ?? 0,
          vendorPackageId: packageId,
          vendorPackageName: pkg?.name || null,
          vendor_package: pkg ? { id: pkg.id, name: pkg.name, price: pkg.price } : null,
          dueDateInterval: setting?.dueDateInterval ?? dm?.dueDateInterval ?? null,
          isolirInterval: setting?.isolirInterval ?? dm?.isolirInterval ?? null,
          mikrotikSelect: mikrotikId,
          routerName: mikrotik?.name || null,
          vendorOdpId: setting?.vendorOdpId ?? null,
          odpPort: setting?.odpPort ?? null,
          taxable: setting?.taxable ?? false,
          taxMasterId: setting?.taxMasterId ?? null,
          discountMasterId: setting?.discountMasterId ?? null,
        };
      })
    );

    // Nama referensi untuk kolom ODP / Pajak / Diskon
    const odpIds = [...new Set(enriched.map((r) => r.vendorOdpId).filter(Boolean))];
    const taxIds = [...new Set(enriched.map((r) => r.taxMasterId).filter(Boolean))];
    const discountIds = [...new Set(enriched.map((r) => r.discountMasterId).filter(Boolean))];
    const [odps, taxes, discounts] = await Promise.all([
      odpIds.length
        ? VendorOdp.findAll({ where: { id: { [Op.in]: odpIds } }, attributes: ["id", "name"], raw: true })
        : [],
      taxIds.length
        ? TaxMasters.findAll({ where: { id: { [Op.in]: taxIds } }, attributes: ["id", "description", "percentage"], raw: true })
        : [],
      discountIds.length
        ? DiscountMasters.findAll({ where: { id: { [Op.in]: discountIds } }, attributes: ["id", "name"], raw: true })
        : [],
    ]);
    const odpMap = new Map(odps.map((o) => [o.id, o.name]));
    const taxMap = new Map(taxes.map((t) => [t.id, t.description]));
    const discountMap = new Map(discounts.map((d) => [d.id, d.name]));
    enriched.forEach((r) => {
      r.odpName = r.vendorOdpId ? odpMap.get(r.vendorOdpId) || null : null;
      r.taxName = r.taxMasterId ? taxMap.get(r.taxMasterId) || null : null;
      r.discountName = r.discountMasterId ? discountMap.get(r.discountMasterId) || null : null;
    });

    return res.json({
      success: true,
      data: { rows: enriched, count },
      countActive,
      countInactive,
      countSuspend,
      countIsolir,
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const getMitraDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const ispId = req.userId;

    const companyInclude = [
      { model: CompanySetting, as: "setting", required: false },
      { model: CompanyAttachment, as: "attachments", required: false },
    ];

    let companyRecord = await CompanyInformation.findOne({
      where: { id, ispId },
      include: companyInclude,
    });

    // Belum ketemu sebagai id → coba resolve dari customerCode member default mitra
    if (!companyRecord && id) {
      const defMember = await Member.findOne({
        where: { customerCode: id },
        include: [{ model: Vendor, attributes: ["id", "userId", "companyInformationId"], required: false }],
      });
      let cid = defMember?.vendor?.companyInformationId || null;
      if (!cid && defMember?.vendor?.userId) {
        const ci = await CompanyInformation.findOne({
          where: { userId: defMember.vendor.userId, ispId },
          attributes: ["id"],
        });
        cid = ci?.id;
      }
      if (cid) {
        companyRecord = await CompanyInformation.findOne({
          where: { id: cid, ispId },
          include: companyInclude,
        });
      }
    }

    if (!companyRecord) return res.json({ success: false, message: "Mitra tidak ditemukan" });

    const company = companyRecord.get({ plain: true });

    const memberCount = company.userId
      ? await Member.count({
          where: { isMitraDefault: { [Op.not]: true } },
          include: {
            model: Vendor,
            where: { userId: company.userId },
            required: true,
          },
        })
      : 0;

    const defMember = company.userId
      ? await Member.findOne({
          where: { isMitraDefault: true },
          include: { model: Vendor, where: { userId: company.userId }, required: true, attributes: [] },
          attributes: ["id", "status", "isolir", "latitude", "longitude", "useRadius", "customerCode"],
          order: [["id", "ASC"]],
        })
      : null;

    // Pre-fill checkbox "Gunakan MikroTik ISP" dari deklarasi akses
    // (mikrotikAccessList) — bukan sekadar keberadaan row clone — agar setelah
    // dinonaktifkan (akses dilepas) checkbox kembali kosong di form edit.
    const perm = company.userId
      ? await UserPermissions.findOne({
          where: { userId: company.userId },
          attributes: ["mikrotikAccessList"],
          raw: true,
        })
      : null;
    const accessIds = (perm?.mikrotikAccessList || "")
      .split(",")
      .map((n) => Number(n))
      .filter((n) => n > 0);
    const validSources = [];
    if (accessIds.length) {
      const accessRows = await VendorMikrotik.findAll({
        where: { id: { [Op.in]: accessIds } },
        attributes: ["id", "userId", "sourceMikrotikId"],
        raw: true,
      });
      for (const r of accessRows) {
        if (r.sourceMikrotikId) validSources.push(r.sourceMikrotikId);
        else if (Number(r.userId) === Number(ispId)) validSources.push(r.id);
      }
    }

    return res.json({
      success: true,
      data: {
        ...company,
        status: defMember ? Number(defMember.status) : company.status,
        isolir: defMember ? !!defMember.isolir : false,
        latitude: defMember?.latitude ?? null,
        longitude: defMember?.longitude ?? null,
        useRadius: defMember ? !!defMember.useRadius : false,
        customerCode: defMember?.customerCode || null,
        ispMikrotikIds: [...new Set(validSources)],
        memberCount,
      },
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

    if (!company.userId) {
      return res.json({
        success: true,
        data: { memberCount: 0, activeCount: 0, isolirCount: 0, disableCount: 0, totalRevenue: 0, monthlyRevenue: 0, recentPayments: [] },
      });
    }

    const memberBase = {
      where: { isMitraDefault: { [Op.not]: true } },
      include: { model: Vendor, where: { userId: company.userId }, required: true },
    };

    const currentMonthYear = DateTime.now().setZone("Asia/Jakarta").toFormat("yyyy-MM");

    const [memberCount, activeCount, isolirCount, disableCount, totalRevenue, monthlyRevenue, recentPayments] = await Promise.all([
      Member.count({ where: memberBase.where, include: memberBase.include }),
      Member.count({ where: { ...memberBase.where, status: 1, isolir: { [Op.not]: true } }, include: memberBase.include }),
      Member.count({ where: { ...memberBase.where, isolir: true }, include: memberBase.include }),
      Member.count({ where: { ...memberBase.where, status: 0 }, include: memberBase.include }),
      HistoryPayment.sum("totalAmount", {
        where: { status: "SUCCESS", "$vendor.userId$": company.userId },
        include: { model: Vendor, attributes: [], required: true },
      }),
      HistoryPayment.sum("totalAmount", {
        where: { status: "SUCCESS", monthYear: currentMonthYear, "$vendor.userId$": company.userId },
        include: { model: Vendor, attributes: [], required: true },
      }),
      HistoryPayment.findAll({
        attributes: ["id", "invoiceId", "totalAmount", "status", "approveDate", "monthYear", "createdAt"],
        where: { "$vendor.userId$": company.userId },
        include: { model: Vendor, attributes: ["name"], required: true },
        order: [["createdAt", "DESC"]],
        limit: 5,
        raw: true,
        nest: true,
      }),
    ]);

    return res.json({
      success: true,
      data: {
        memberCount,
        activeCount,
        isolirCount,
        disableCount,
        totalRevenue: totalRevenue || 0,
        monthlyRevenue: monthlyRevenue || 0,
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
    const { page = 1, pageSize = 20, search } = req.query;
    const offset = (page - 1) * pageSize;
    const ispId = req.userId;

    const company = await CompanyInformation.findOne({
      where: { id, ispId },
    });
    if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });
    if (!company.userId) return res.json({ success: true, data: { rows: [], count: 0 } });

    const where = { isMitraDefault: { [Op.not]: true } };
    if (search) {
      where[Op.or] = [
        { username: { [Op.like]: `%${search}%` } },
        { whatsappNo: { [Op.like]: `%${search}%` } },
        { "$user.name$": { [Op.like]: `%${search}%` } },
        { "$user.email$": { [Op.like]: `%${search}%` } },
      ];
    }

    const { rows, count } = await Member.findAndCountAll({
      where,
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
      subQuery: false,
      distinct: true,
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

export const getMitraPayments = async (req, res) => {
  try {
    const { id } = req.params;
    const { page = 1, pageSize = 10, search } = req.query;
    const offset = (page - 1) * pageSize;
    const ispId = req.userId;

    const company = await CompanyInformation.findOne({ where: { id, ispId } });
    if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });
    if (!company.userId) return res.json({ success: true, data: { rows: [], count: 0 } });

    const where = { "$vendor.userId$": company.userId };
    if (search) {
      where[Op.or] = [
        { invoiceId: { [Op.like]: `%${search}%` } },
        { name: { [Op.like]: `%${search}%` } },
        { paymentMethod: { [Op.like]: `%${search}%` } },
      ];
    }

    const { rows, count } = await HistoryPayment.findAndCountAll({
      where,
      include: [
        { model: Vendor, attributes: ["name"], required: true },
        { model: Member, attributes: ["id"], required: false, include: [{ model: Users, attributes: ["name"] }] },
      ],
      subQuery: false,
      distinct: true,
      offset,
      limit: Number(pageSize),
      order: [["createdAt", "DESC"]],
    });

    const mapped = rows.map((r) => {
      const plain = r.get({ plain: true });
      return {
        ...plain,
        monthYearView: plain.monthYear ? DateTime.fromISO(plain.monthYear).setLocale("id").toFormat("MMMM yyyy") : null,
      };
    });

    return res.json({ success: true, data: { rows: mapped, count } });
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
    return {
      ...plain,
      mikrotikSelect: routerId,
      routerName: ownRouter.name || vendor.name || null,
    };
  });
};

export const getOwnCustomerDetail = async (req, res) => {
  try {
    const id = req.params.id;
    const vendorIds = await resolveVendorIds(req);
    if (!vendorIds.length) return res.json({ success: false, message: "Pelanggan tidak ditemukan" });

    const member = await Member.findOne({
      where: { id, vendorId: { [Op.in]: vendorIds } },
      include: [
        { model: Users, attributes: ["id", "name", "email", "imageProfile"], required: false },
        { model: Users, as: "sales", required: false, attributes: ["id", "name"] },
        { model: VendorPackage, required: false },
        { model: VendorRegion, as: "vendorRegion", required: false, attributes: ["id", "name"] },
        { model: MemberAttachment, required: false },
        { model: Vendor, as: "vendor", required: false, attributes: ["id", "name", "vendorMikrotikId", "userId"] },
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
      vendorRegionId,
      mikrotikId,
      isolir,
      isConnected,
      billingDate,
      dueDate,
      suspendDate,
      mitraCompanyId,
    } = req.query;
    const offset = (page - 1) * pageSize;
    const currentMonthYear = DateTime.now().toFormat("yyyy-MM");
    const defaultBillingDate = 1;

    let vendorIds;
    if (mitraCompanyId && isIspOwner(req)) {
      const company = await CompanyInformation.findOne({
        where: { id: mitraCompanyId, ispId: req.userId },
        attributes: ["userId"],
      });
      if (!company) return res.json({ success: false, message: "Mitra tidak ditemukan" });
      const vendors = await Vendor.findAll({ where: { userId: company.userId }, attributes: ["id"], raw: true });
      vendorIds = vendors.map((v) => v.id);
    } else {
      vendorIds = await resolveVendorIds(req);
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

    const where = { vendorId: { [Op.in]: vendorIds }, isMitraDefault: { [Op.not]: true } };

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
      const pkgIds = String(vendorPackageId).split(",").map(Number).filter(Boolean);
      if (pkgIds.length) where.vendorPackageId = { [Op.in]: pkgIds };
    }

    if (vendorRegionId) {
      const regionIds = String(vendorRegionId).split(",").map(Number).filter(Boolean);
      if (regionIds.length) where.vendorRegionId = { [Op.in]: regionIds };
    }

    if (isolir !== undefined && isolir !== "") {
      if (isolir === "true") where.isolir = true;
      else if (isolir === "false") where.isolir = false;
      else if (isolir === "disable") where.status = 0;
    }

    if (isConnected !== undefined && isConnected !== "") {
      where.isConnected = isConnected === "true";
    }

    if (mikrotikId) {
      const filteredVendors = await Vendor.findAll({
        where: { id: { [Op.in]: vendorIds }, vendorMikrotikId: Number(mikrotikId) },
        attributes: ["id"],
        raw: true,
      });
      where.vendorId = { [Op.in]: filteredVendors.map((v) => v.id) };
    }

    if (billingDate) {
      if (typeof billingDate === "string" && billingDate.includes("_")) {
        const [start, end] = billingDate.split("_").map(Number);
        if (start <= end) {
          where.billingDate = { [Op.between]: [start, end] };
        } else {
          where.billingDate = { [Op.or]: [{ [Op.gte]: start }, { [Op.lte]: end }] };
        }
      } else {
        where.billingDate = billingDate;
      }
    }

    if (dueDate) {
      where[Op.and] = where[Op.and] || [];
      const dueDateLiteral = Sequelize.literal(
        `DAY(DATE_ADD(STR_TO_DATE('${currentMonthYear}-01', '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(member.billingDate, ''), ${defaultBillingDate}) AS SIGNED) - 1 + CAST(COALESCE(member.dueDateInterval, 0) AS SIGNED)) DAY))`,
      );
      if (typeof dueDate === "string" && dueDate.includes("_")) {
        const [start, end] = dueDate.split("_").map(Number);
        if (start <= end) {
          where[Op.and].push(Sequelize.where(dueDateLiteral, { [Op.between]: [start, end] }));
        } else {
          where[Op.and].push({
            [Op.or]: [
              Sequelize.where(dueDateLiteral, { [Op.gte]: start }),
              Sequelize.where(dueDateLiteral, { [Op.lte]: end }),
            ],
          });
        }
      } else {
        where[Op.and].push(Sequelize.where(dueDateLiteral, dueDate));
      }
    }

    if (suspendDate) {
      where[Op.and] = where[Op.and] || [];
      const suspendDateLiteral = Sequelize.literal(
        `DAY(DATE_ADD(STR_TO_DATE('${currentMonthYear}-01', '%Y-%m-%d'), INTERVAL (CAST(COALESCE(NULLIF(member.billingDate, ''), ${defaultBillingDate}) AS SIGNED) - 1 + CAST(COALESCE(member.dueDateInterval, 0) AS SIGNED) + CAST(COALESCE(member.isolirInterval, 0) AS SIGNED)) DAY))`,
      );
      if (typeof suspendDate === "string" && suspendDate.includes("_")) {
        const [start, end] = suspendDate.split("_").map(Number);
        if (start <= end) {
          where[Op.and].push(Sequelize.where(suspendDateLiteral, { [Op.between]: [start, end] }));
        } else {
          where[Op.and].push({
            [Op.or]: [
              Sequelize.where(suspendDateLiteral, { [Op.gte]: start }),
              Sequelize.where(suspendDateLiteral, { [Op.lte]: end }),
            ],
          });
        }
      } else {
        where[Op.and].push(Sequelize.where(suspendDateLiteral, suspendDate));
      }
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

    const baseCountWhere = { vendorId: { [Op.in]: vendorIds }, isMitraDefault: { [Op.not]: true } };
    const countInclude = [{ model: Users, required: false }];

    const [totalMember, countActiveMember, countIsolir, countDisconnect, countDisable] = await Promise.all([
      Member.count({ where: baseCountWhere, include: countInclude }),
      Member.count({ where: { ...baseCountWhere, status: 1, isConnected: true, isolir: false }, include: countInclude }),
      Member.count({ where: { ...baseCountWhere, status: 1, isolir: true }, include: countInclude }),
      Member.count({ where: { ...baseCountWhere, status: 1, isConnected: false, isolir: false }, include: countInclude }),
      Member.count({ where: { ...baseCountWhere, status: 0 }, include: countInclude }),
    ]);

    return res.json({
      success: true,
      data: { rows: mappedRows, count },
      totalMember,
      countActiveMember,
      countIsolir,
      countDisconnect,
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
    if (!name) validateData.push({ path: "name", message: "Nama pelanggan wajib diisi" });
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

    const useIspMikrotik = toBool(req.body.useIspMikrotik);
    const ispMikrotikIds = Array.isArray(req.body.ispMikrotikIds)
      ? [
          ...new Set(
            req.body.ispMikrotikIds
              .map(Number)
              .filter((n) => Number.isInteger(n) && n > 0),
          ),
        ]
      : [];

    if (useIspMikrotik && ispMikrotikIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: [
          { path: "ispMikrotikIds", message: "Pilih minimal 1 MikroTik ISP" },
        ],
      });
    }

    if (useIspMikrotik) {
      const ownMikrotiks = await VendorMikrotik.findAll({
        where: { id: { [Op.in]: ispMikrotikIds }, userId: ispId },
        attributes: ["id"],
        raw: true,
      });
      if (ownMikrotiks.length !== ispMikrotikIds.length) {
        return res.status(400).json({
          success: false,
          message: "SequelizeValidationError",
          error: [
            { path: "ispMikrotikIds", message: "MikroTik ISP tidak valid" },
          ],
        });
      }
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

    const mitraPermissions = listPermissionIsp.filter((p) => !p.startsWith("mitra_"));
    await UserPermissions.create({
      name: mitraPermissions.join(","),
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

    const [vendorRecord] = await Vendor.findOrCreate({
      where: { userId: userCreate.id },
      defaults: {
        userId: userCreate.id,
        name,
        vendorCode,
        status: 1,
        companyInformationId: company.id,
        timeZone: timeZone || "Asia/Jakarta",
        vendorMikrotikId: req.body.mikrotikId ? Number(req.body.mikrotikId) : null,
      },
    });

    const defaultMember = await createMitraDefaultMember(vendorRecord.id, userCreate.id, vendorCode, req.body);

    // Jurnal biaya pasang mitra (bila nominal > 0 & COA dipilih)
    await syncInstallationFeeJournal({
      memberId: defaultMember.id,
      memberName: name,
      fee: req.body.installationFee,
      coaAccountId: req.body.coaAccountId,
      vendorId: vendorRecord.id,
      userId: req.userId,
    });

    const cloneMikrotikIds = [];
    if (useIspMikrotik) {
      for (const sourceId of ispMikrotikIds) {
        const source = await VendorMikrotik.findOne({
          where: { id: sourceId, userId: ispId },
        });
        if (!source) continue;

        const clone = await findOrCreateMikrotikClone(source, userCreate.id);

        const [cloneVendor] = await Vendor.findOrCreate({
          where: { userId: userCreate.id, vendorMikrotikId: clone.id },
          defaults: {
            userId: userCreate.id,
            name: clone.name,
            vendorCode: generateCodeCustomer(5),
            status: 1,
            companyInformationId: company.id,
            timeZone: timeZone || "Asia/Jakarta",
            vendorMikrotikId: clone.id,
          },
        });

        if (!cloneVendor.sessionToken) {
          await Vendor.update(
            {
              sessionToken: encryptSession(
                JSON.stringify({
                  userId: userCreate.id,
                  vendorId: cloneVendor.id,
                  mikrotikId: clone.id,
                  companyInformationId: company.id,
                }),
              ),
            },
            { where: { id: cloneVendor.id } },
          );
        }

        cloneMikrotikIds.push(clone.id);
      }

      // Akses: id clone + (bila ada) server lama yang menunjuk langsung row
      // ISP — agar dashboard/top-usage mitra tetap memuat vendor utamanya.
      const directId = req.body.mikrotikId ? Number(req.body.mikrotikId) : null;
      const accessIds = [
        ...new Set([...(directId ? [directId] : []), ...cloneMikrotikIds]),
      ];
      if (accessIds.length) {
        const permission = await UserPermissions.findOne({
          where: { userId: userCreate.id },
        });
        if (permission) {
          const existing = permission.mikrotikAccessList
            ? permission.mikrotikAccessList
                .split(",")
                .map((item) => Number(item))
                .filter((item) => item > 0)
            : [];
          const merged = [...new Set([...existing, ...accessIds])];
          await UserPermissions.update(
            { mikrotikAccessList: merged.toString() },
            { where: { id: permission.id } },
          );
        }
      }
    }

    const imageHomeUrl = await resolveImageHome(req, null);
    await upsertCompanySetting(company.id, req.body, imageHomeUrl);
    await syncCompanyAttachments(company.id, req);

    return res.json({ success: true, message: "Mitra berhasil ditambahkan", data: company });
  } catch (error) {
    const msg = error?.errors?.[0]?.message || error.message || "Gagal menambahkan mitra";
    return res.status(400).json({ success: false, message: msg });
  }
};

export const bulkCreateMitra = async (req, res) => {
  try {
    const ispId = req.userId;
    const { data, memberType = "ppoe", mikrotikSelect = null } = req.body;
    if (!Array.isArray(data) || data.length === 0) {
      return res.status(400).json({ success: false, message: "Tidak ada data yang dikirim" });
    }

    const salt = await bcrypt.genSalt();
    const mitraPermissions = listPermissionIsp
      .filter((p) => !p.startsWith("mitra_"))
      .join(",");

    let created = 0;
    const errors = [];

    for (let i = 0; i < data.length; i++) {
      const item = data[i] || {};
      try {
        const itemPassword = item.password || item.accountPassword;
        if (!item.name || !item.email || !item.whatsappNo || !itemPassword) {
          errors.push({ index: i, message: "Nama, email, WhatsApp, password wajib diisi" });
          continue;
        }
        const existingUser = await Users.findOne({ where: { email: item.email } });
        if (existingUser) {
          errors.push({ index: i, message: `Email ${item.email} sudah terdaftar` });
          continue;
        }
        const vendorCode = generateCodeCustomer(5);
        const userCreate = await Users.create({
          name: item.name,
          email: item.email,
          password: await bcrypt.hash(itemPassword, salt),
          role: "vendor",
          roleName: "Full Admin",
          referralCode: vendorCode,
          verifiedAt: new Date(),
        });
        await UserPermissions.create({
          name: mitraPermissions,
          whatsappNo: item.whatsappNo,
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
          name: item.name,
          email: item.email,
          vendorCode,
          whatsappNo: normalizeWhatsApp(item.whatsappNo),
          address: (item.address && String(item.address).trim()) || "-",
          timeZone: item.timeZone || "Asia/Jakarta",
          status: item.status !== undefined && item.status !== "" ? Number(item.status) : 1,
        });
        const [vendorRecord] = await Vendor.findOrCreate({
          where: { userId: userCreate.id },
          defaults: {
            userId: userCreate.id,
            name: item.name,
            vendorCode,
            status: 1,
            companyInformationId: company.id,
            timeZone: item.timeZone || "Asia/Jakarta",
            vendorMikrotikId: mikrotikSelect ? Number(mikrotikSelect) : null,
          },
        });
        await createMitraDefaultMember(vendorRecord.id, userCreate.id, vendorCode, {
          ...item,
          password: itemPassword,
          memberType: item.memberType || memberType,
        });
        created++;
      } catch (e) {
        errors.push({ index: i, message: e.message });
      }
    }

    return res.json({
      success: true,
      message: `${created} mitra berhasil ditambahkan`,
      data: { created, errors },
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Gagal menambahkan mitra" });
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
    if (!name) validateData.push({ path: "name", message: "Nama pelanggan wajib diisi" });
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

    const useIspMikrotik = toBool(req.body.useIspMikrotik);
    const ispMikrotikIds = Array.isArray(req.body.ispMikrotikIds)
      ? [
          ...new Set(
            req.body.ispMikrotikIds
              .map(Number)
              .filter((n) => Number.isInteger(n) && n > 0),
          ),
        ]
      : [];

    if (useIspMikrotik) {
      if (!ispMikrotikIds.length) {
        return res.status(400).json({
          success: false,
          message: "SequelizeValidationError",
          error: [{ path: "ispMikrotikIds", message: "Pilih minimal 1 MikroTik ISP" }],
        });
      }
      const ownMikrotiks = await VendorMikrotik.findAll({
        where: { id: { [Op.in]: ispMikrotikIds }, userId: ispId },
        attributes: ["id"],
        raw: true,
      });
      if (ownMikrotiks.length !== ispMikrotikIds.length) {
        return res.status(400).json({
          success: false,
          message: "SequelizeValidationError",
          error: [{ path: "ispMikrotikIds", message: "MikroTik ISP tidak valid" }],
        });
      }
      if (!company.userId) {
        return res.status(400).json({
          success: false,
          message: "SequelizeValidationError",
          error: [{ path: "ispMikrotikIds", message: "Mitra tidak memiliki akun user" }],
        });
      }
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

    // Nonaktifkan "Gunakan MikroTik ISP" (hanya bila dikonfirmasi dari form
    // lewat flag deactivateIspMikrotik): HAPUS pelanggan milik mitra yang ada
    // di router ISP + lepas deklarasi akses (mikrotikAccessList). Row clone &
    // link vendor dipertahankan agar riwayat tetap valid dan aktivasi ulang
    // tidak membuat vendor ganda.
    const wantsDeactivate = !useIspMikrotik && toBool(req.body.deactivateIspMikrotik);
    let deactivatedCount = 0;
    if (wantsDeactivate && company.userId) {
      const cloneIds = (
        await VendorMikrotik.findAll({
          where: { userId: company.userId, sourceMikrotikId: { [Op.not]: null } },
          attributes: ["id"],
          raw: true,
        })
      ).map((r) => r.id);
      const ispRowIds = (
        await VendorMikrotik.findAll({
          where: { userId: ispId },
          attributes: ["id"],
          raw: true,
        })
      ).map((r) => r.id);

      const mitraVendors = await Vendor.findAll({
        where: { userId: company.userId, vendorMikrotikId: { [Op.not]: null } },
        attributes: ["id", "vendorMikrotikId"],
        raw: true,
      });
      const targetVendorIds = mitraVendors
        .filter(
          (v) => cloneIds.includes(v.vendorMikrotikId) || ispRowIds.includes(v.vendorMikrotikId),
        )
        .map((v) => v.id);

      if (targetVendorIds.length) {
        const victims = await Member.findAll({
          where: {
            vendorId: { [Op.in]: targetVendorIds },
            isMitraDefault: { [Op.ne]: true },
          },
          attributes: ["id", "userId"],
          raw: true,
        });
        if (victims.length) {
          await Member.destroy({ where: { id: { [Op.in]: victims.map((m) => m.id) } } });
          const portalUserIds = [
            ...new Set(
              victims
                .map((m) => m.userId)
                .filter(Boolean)
                .filter((id) => id !== company.userId),
            ),
          ];
          if (portalUserIds.length) {
            await Users.destroy({
              where: { id: { [Op.in]: portalUserIds }, role: "member" },
            });
          }
          deactivatedCount = victims.length;
        }
      }

      // Lepas deklarasi akses: buang id row ISP + clone dari mikrotikAccessList
      const removeIds = [...new Set([...cloneIds, ...ispRowIds])];
      const perm = await UserPermissions.findOne({ where: { userId: company.userId } });
      if (perm?.mikrotikAccessList) {
        const kept = perm.mikrotikAccessList
          .split(",")
          .map((n) => Number(n))
          .filter((n) => n > 0 && !removeIds.includes(n));
        await UserPermissions.update(
          // null (bukan "") — validasi notEmpty menolak string kosong
          { mikrotikAccessList: kept.length ? kept.toString() : null },
          { where: { id: perm.id } },
        );
      }
    }

    // Clone MikroTik ISP (aditif): id yang belum ada di-clone; clone lama tidak
    // dihapus meski centang dilepas agar vendor/pelanggan di row itu tidak yatim.
    if (useIspMikrotik) {
      for (const sourceId of ispMikrotikIds) {
        const source = await VendorMikrotik.findOne({
          where: { id: sourceId, userId: ispId },
        });
        if (!source) continue;

        const clone = await findOrCreateMikrotikClone(source, company.userId);

        const [cloneVendor] = await Vendor.findOrCreate({
          where: { userId: company.userId, vendorMikrotikId: clone.id },
          defaults: {
            userId: company.userId,
            name: clone.name,
            vendorCode: generateCodeCustomer(5),
            status: 1,
            companyInformationId: company.id,
            timeZone: company.timeZone || "Asia/Jakarta",
            vendorMikrotikId: clone.id,
          },
        });

        if (!cloneVendor.sessionToken) {
          await Vendor.update(
            {
              sessionToken: encryptSession(
                JSON.stringify({
                  userId: company.userId,
                  vendorId: cloneVendor.id,
                  mikrotikId: clone.id,
                  companyInformationId: company.id,
                }),
              ),
            },
            { where: { id: cloneVendor.id } },
          );
        }
      }

      // Akses: semua row clone milik mitra + (bila ada) server lama yang
      // menunjuk langsung row ISP — agar dashboard mitra tetap lengkap.
      const cloneRows = await VendorMikrotik.findAll({
        where: { userId: company.userId, sourceMikrotikId: { [Op.not]: null } },
        attributes: ["id"],
        raw: true,
      });
      const directId = req.body.mikrotikId ? Number(req.body.mikrotikId) : null;
      const accessIds = [
        ...new Set([...(directId ? [directId] : []), ...cloneRows.map((r) => r.id)]),
      ];
      if (accessIds.length) {
        await addMikrotikAccess(company.userId, accessIds);
      }
    }

    // Default member: buat bila belum ada (vendor yang punya router dulu,
    // fallback vendor utama), lalu sinkron username & tipe layanan dari form
    // edit — sumber tampilan username ada di company_setting, tapi
    // status/isConnected dihitung dari member default, jadi keduanya wajib sama.
    let defMember = await findMitraDefaultMember(company);
    if (!defMember && company.userId) {
      const targetVendor =
        (await Vendor.findOne({
          where: { userId: company.userId, vendorMikrotikId: { [Op.not]: null } },
          order: [["id", "ASC"]],
        })) ||
        (await Vendor.findOne({
          where: { userId: company.userId },
          order: [["id", "ASC"]],
        }));
      if (targetVendor) {
        defMember = await createMitraDefaultMember(
          targetVendor.id,
          company.userId,
          company.vendorCode,
          req.body,
        );
      }
    }
    if (defMember) {
      const patch = {};
      if (req.body.status !== undefined && req.body.status !== null && req.body.status !== "") patch.status = Number(req.body.status);
      if (req.body.isolir !== undefined) patch.isolir = toBool(req.body.isolir);
      if (req.body.latitude !== undefined) patch.latitude = req.body.latitude || null;
      if (req.body.longitude !== undefined) patch.longitude = req.body.longitude || null;
      if (req.body.useRadius !== undefined) patch.useRadius = toBool(req.body.useRadius);
      if (req.body.username != null && String(req.body.username).trim() !== "") patch.username = String(req.body.username).trim();
      if (req.body.memberType) patch.memberType = req.body.memberType;

      const codeInput = req.body.customerCode != null ? String(req.body.customerCode).trim() : "";
      let nextCode = codeInput || defMember.customerCode || null;
      if (!nextCode) nextCode = String(Math.floor(Math.random() * 9000000000) + 1000000000);
      if (nextCode !== defMember.customerCode) {
        const dupCode = await Member.findOne({ where: { customerCode: nextCode, id: { [Op.ne]: defMember.id } } });
        if (dupCode) {
          return res.status(400).json({ success: false, message: "ID Mitra sudah dipakai" });
        }
        patch.customerCode = nextCode;
      }

      if (Object.keys(patch).length) await defMember.update(patch);

      // Sinkron jurnal biaya pasang: nominal berubah → jurnal diupdate; 0 → dihapus
      if (req.body.installationFee !== undefined || req.body.coaAccountId !== undefined) {
        await syncInstallationFeeJournal({
          memberId: defMember.id,
          memberName: name,
          fee: req.body.installationFee,
          coaAccountId: req.body.coaAccountId,
          vendorId: defMember.vendorId,
          userId: req.userId,
        });
      }
    }

    return res.json({
      success: true,
      message:
        deactivatedCount > 0
          ? `${deactivatedCount} pelanggan dihapus karena akses MikroTik ISP dinonaktifkan`
          : "Mitra berhasil diperbarui",
      data: company,
    });
  } catch (error) {
    const msg = error?.errors?.[0]?.message || error.message || "Gagal memperbarui mitra";
    return res.status(400).json({ success: false, message: msg });
  }
};

// Tambah id row mikrotik ke mikrotikAccessList (idempoten).
async function addMikrotikAccess(userId, ids) {
  const clean = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))];
  if (!clean.length) return;
  const permission = await UserPermissions.findOne({ where: { userId } });
  if (!permission) return;
  const existing = permission.mikrotikAccessList
    ? permission.mikrotikAccessList.split(",").map((n) => Number(n)).filter((n) => n > 0)
    : [];
  const merged = [...new Set([...existing, ...clean])];
  await UserPermissions.update(
    { mikrotikAccessList: merged.toString() },
    { where: { id: permission.id } },
  );
}

async function findMitraDefaultMember(company) {
  if (!company.userId) return null;
  const vendors = await Vendor.findAll({ where: { userId: company.userId }, attributes: ["id"], raw: true });
  const vendorIds = vendors.map((v) => v.id);
  if (!vendorIds.length) return null;
  return Member.findOne({ where: { vendorId: { [Op.in]: vendorIds }, isMitraDefault: true } });
}

export const changeMitraSuspend = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({ where: { id, ispId: req.userId } });
    if (!company) return res.status(404).json({ success: false, message: "Mitra tidak ditemukan" });

    const member = await findMitraDefaultMember(company);
    if (!member) return res.status(404).json({ success: false, message: "Member default mitra tidak ditemukan" });

    const suspend = req.body?.suspend !== undefined
      ? toBool(req.body.suspend)
      : Number(member.status) === 1;
    await member.update({ status: suspend ? 0 : 1 });
    return res.json({
      success: true,
      message: suspend ? "Mitra berhasil disuspend" : "Mitra berhasil diaktivasi",
      data: { status: suspend ? 0 : 1 },
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Gagal mengubah status suspend mitra" });
  }
};

export const changeMitraIsolir = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({ where: { id, ispId: req.userId } });
    if (!company) return res.status(404).json({ success: false, message: "Mitra tidak ditemukan" });

    const member = await findMitraDefaultMember(company);
    if (!member) return res.status(404).json({ success: false, message: "Member default mitra tidak ditemukan" });

    const isolir = req.body?.isolir !== undefined ? toBool(req.body.isolir) : !member.isolir;
    await member.update({ isolir });
    return res.json({
      success: true,
      message: isolir ? "Mitra berhasil diisolir" : "Mitra berhasil diaktifkan",
      data: { isolir },
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Gagal mengubah status isolir mitra" });
  }
};

export const changeMitraDisable = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await CompanyInformation.findOne({ where: { id, ispId: req.userId } });
    if (!company) return res.status(404).json({ success: false, message: "Mitra tidak ditemukan" });

    const member = await findMitraDefaultMember(company);
    if (!member) return res.status(404).json({ success: false, message: "Member default mitra tidak ditemukan" });

    const status = req.body?.status !== undefined ? Number(req.body.status) : (Number(member.status) === 1 ? 0 : 1);
    await member.update({ status });
    return res.json({
      success: true,
      message: status === 1 ? "Mitra berhasil diaktivasi" : "Mitra berhasil disuspend",
      data: { status },
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Gagal mengubah status mitra" });
  }
};

export const downloadExcelTemplateMitra = (req, res) => {
  try {
    const headers = ["Nama", "Email", "WhatsApp", "Password", "Tipe Servis", "Alamat", "Zona Waktu", "Status"];
    const sample = [
      {
        "Nama": "RT/RW Net Contoh",
        "Email": "mitra.contoh@email.com",
        "WhatsApp": "08123456789",
        "Password": "password123",
        "Tipe Servis": "ppoe",
        "Alamat": "Jl. Contoh No. 1",
        "Zona Waktu": "Asia/Jakarta",
        "Status": 1,
      },
    ];
    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(sample, { header: headers });
    worksheet["!cols"] = headers.map(() => ({ wch: 24 }));
    xlsx.utils.book_append_sheet(workbook, worksheet, "Data Mitra");

    const instructionSheet = xlsx.utils.aoa_to_sheet([
      ["PETUNJUK PENGISIAN TEMPLATE MITRA"],
      [],
      ["Kolom", "Keterangan"],
      ["Nama", "Wajib. Nama pelanggan / pemilik mitra"],
      ["Email", "Wajib. Harus unik (belum terdaftar)"],
      ["WhatsApp", "Wajib. Nomor WhatsApp mitra"],
      ["Password", "Wajib. Password login mitra"],
      ["Tipe Servis", "ppoe / hotspot / static (opsional, default ppoe)"],
      ["Alamat", "Opsional"],
      ["Zona Waktu", "Opsional, default Asia/Jakarta"],
      ["Status", "1 = Aktif, 0 = Suspend (opsional, default 1)"],
    ]);
    instructionSheet["!cols"] = [{ wch: 18 }, { wch: 50 }];
    xlsx.utils.book_append_sheet(workbook, instructionSheet, "Instruksi");

    const buffer = xlsx.write(workbook, { bookType: "xlsx", type: "buffer" });
    res.setHeader("Content-Disposition", "attachment; filename=template_upload_mitra.xlsx");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    return res.send(buffer);
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Gagal membuat template" });
  }
};

export const uploadExcelMitra = async (req, res) => {
  try {
    const excelFile = req.files?.file;
    if (!excelFile) {
      return res.status(400).json({ success: false, message: "File Excel wajib di-upload" });
    }
    const maxSize = 5 * 1024 * 1024;
    if (excelFile.size > maxSize) {
      return res.status(400).json({ success: false, message: "Ukuran file maksimal 5MB" });
    }

    const parseResult = parseExcelFile(excelFile);
    if (!parseResult.success) {
      return res.status(400).json({ success: false, message: parseResult.message || "Gagal membaca file Excel" });
    }
    const raw = parseResult.data;
    if (!raw.length) {
      return res.status(400).json({ success: false, message: "File Excel kosong" });
    }

    const ispId = req.userId;
    const salt = await bcrypt.genSalt();
    const mitraPermissions = listPermissionIsp.filter((p) => !p.startsWith("mitra_")).join(",");

    let created = 0;
    const errors = [];

    for (let i = 0; i < raw.length; i++) {
      const row = raw[i];
      const rowNumber = i + 2;
      const name = String(row["Nama"] || "").trim();
      const email = String(row["Email"] || "").trim();
      const whatsappNo = String(row["WhatsApp"] || "").trim();
      const password = String(row["Password"] || "").trim();
      const memberType = String(row["Tipe Servis"] || "ppoe").trim() || "ppoe";
      const address = String(row["Alamat"] || "").trim();
      const timeZone = String(row["Zona Waktu"] || "Asia/Jakarta").trim() || "Asia/Jakarta";
      const statusRaw = String(row["Status"] ?? "").trim();
      const status = statusRaw === "" ? 1 : Number(statusRaw);

      try {
        if (!name || !email || !whatsappNo || !password) {
          errors.push({ row: rowNumber, message: "Nama, Email, WhatsApp, dan Password wajib diisi" });
          continue;
        }
        const existingUser = await Users.findOne({ where: { email } });
        if (existingUser) {
          errors.push({ row: rowNumber, message: `Email ${email} sudah terdaftar` });
          continue;
        }

        const vendorCode = generateCodeCustomer(5);
        const userCreate = await Users.create({
          name,
          email,
          password: await bcrypt.hash(password, salt),
          role: "vendor",
          roleName: "Full Admin",
          referralCode: vendorCode,
          verifiedAt: new Date(),
        });
        await UserPermissions.create({ name: mitraPermissions, whatsappNo, userId: userCreate.id });
        await RekeningVendor.create({ balance: 0, vendorPaymentType: "default", userId: userCreate.id });

        const company = await CompanyInformation.create({
          userId: userCreate.id,
          ispId,
          name,
          email,
          vendorCode,
          whatsappNo: normalizeWhatsApp(whatsappNo),
          address: address || "-",
          timeZone,
          status: status === 0 ? 0 : 1,
        });

        const [vendorRecord] = await Vendor.findOrCreate({
          where: { userId: userCreate.id },
          defaults: {
            userId: userCreate.id,
            name,
            vendorCode,
            status: 1,
            companyInformationId: company.id,
            timeZone,
          },
        });

        await createMitraDefaultMember(vendorRecord.id, userCreate.id, vendorCode, {
          memberType,
          status: status === 0 ? 0 : 1,
        });
        created++;
      } catch (e) {
        errors.push({ row: rowNumber, message: e.message });
      }
    }

    return res.json({
      success: true,
      message: `${created} mitra berhasil diimport`,
      data: { created, errors },
      errors,
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Gagal import data mitra" });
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
        const memberCount = await Member.count({ where: { vendorId: { [Op.in]: vendorIds }, isMitraDefault: { [Op.not]: true } } });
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

export const impersonateMitra = async (req, res) => {
  try {
    const { id } = req.params;
    const ispId = req.userId;

    const company = await CompanyInformation.findOne({ where: { id, ispId } });
    if (!company || !company.userId) {
      return res.status(404).json({ success: false, message: "Mitra tidak ditemukan" });
    }

    const user = await Users.findOne({ where: { id: company.userId } });
    if (!user || user.role !== "vendor") {
      return res.status(404).json({ success: false, message: "Akun mitra tidak ditemukan" });
    }

    if (Number(company.status) === 0) {
      return res.status(400).json({ success: false, message: "Mitra sedang nonaktif" });
    }

    const permission = await UserPermissions.findOne({
      where: { userId: user.id },
      attributes: ["regionAccessList"],
      raw: true,
    });

    const saveToken = {
      userId: user.id,
      name: user.name,
      email: user.email,
      role: "vendor",
      roleName: user.roleName,
      companyId: company.id,
      vendorCode: company.vendorCode,
      vendorId: null,
      userChildId: null,
      regionAccessList: permission?.regionAccessList || null,
      impersonatedBy: req.userId,
    };

    const accessToken = jwt.sign(saveToken, process.env.ACCESS_TOKEN_SECRET, {
      expiresIn: "2h",
    });

    return res.json({ success: true, accessToken, message: "Berhasil" });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal login sebagai mitra",
    });
  }
};

export const getIspOdpList = async (req, res) => {
  try {
    const { type } = req.query;

    const ownerIds = await resolveOwnerIds(req);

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
      include: [
        {
          model: Member,
          attributes: [
            "id",
            "customerCode",
            "latitude",
            "longitude",
            "imageHome",
            "username",
            "memberType",
            "vendorId",
            "isolir",
            "isConnected",
            "odpPort",
            "memberId",
          ],
          required: false,
          include: {
            model: Users,
            attributes: ["name", "email", "imageProfile"],
            required: false,
          },
        },
        {
          model: VendorMikrotik,
        },
      ],
    });

    // Pelanggan independen (punya koordinat, tidak terikat ODP) — alur sama dengan
    // getListODp di controller/vendor/odpController.js (halaman peta ODP).
    const independentMembers = await Member.findAll({
      where: {
        vendorOdpId: null,
        latitude: { [Op.not]: null },
        longitude: { [Op.not]: null },
      },
      include: [
        {
          model: Users,
          as: "user",
          attributes: ["name", "email", "imageProfile"],
        },
        {
          model: Vendor,
          required: true,
          attributes: [],
          where: { userId: req.userId },
        },
      ],
    });

    return res.json({
      success: true,
      data: { rows, count: rows.length },
      independentMembers,
    });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};
