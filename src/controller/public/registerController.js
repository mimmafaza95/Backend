import express from "express";
import CompanyInformation from "../../models/CompanyInformation.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { Op } from "sequelize";
import * as Sentry from "@sentry/node";
import TaskGroup from "../../models/TaskGroup.js";
import TaskManagement from "../../models/TaskManagement.js";
import StatusTask from "../../models/StatusTask.js";
import TaskAttachments from "../../models/TaskAttacments.js";
import TaskAsignUser from "../../models/TaskAsignUser.js";
import Users from "../../models/Users.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import SocketIo from "../../helper/Socket-io.js";
import { uploadToGallery } from "../../helper/GalleryHelper.js";
import { DateTime } from "luxon";
import MappingProfile from "../../models/MappingProfile.js";
import VendorPackage from "../../models/VendorPackage.js";
import VendorRegion from "../../models/VendorRegion.js";
import Member from "../../models/Member.js";
import UserPermissions from "../../models/UserPermissions.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import bcrypt from "bcryptjs";
import { generateCodeCustomer } from "../../helper/HelperAll.js";
import { listPermissionIsp } from "../../config/listPermissionIsp.js";
const router = express.Router();

const defaultConfig = {
  enabled: false,
  fields: {
    name: { enabled: true, required: true, label: 'Nama Lengkap' },
    whatsappNo: { enabled: true, required: true, label: 'No. WhatsApp' },
    email: { enabled: true, required: false, label: 'Email' },
    address: { enabled: true, required: true, label: 'Alamat Lengkap' },
    vendorPackage: { enabled: true, required: true, label: 'Paket Internet' },
    vendorRegion: { enabled: true, required: false, label: 'Wilayah' },
    notes: { enabled: true, required: false, label: 'Catatan' },
    installationDate: { enabled: false, required: false, label: 'Tanggal Install' }
  },
  settings: {
    showCompanyLogo: true,
    showCompanyBanner: true,
    requireWhatsappVerification: false,
    notifyAdminWhatsapp: true,
    autoCreateMember: false,
    defaultMemberType: 'hotspot',
    useRadius: false,
    excludedPackages: []
  }
};

const getPrimaryIspCompany = async () => {
  const owners = await Users.findAll({
    where: { role: "isp" },
    attributes: ["id"],
    raw: true,
  });
  const ownerIds = owners.map((o) => o.id);
  if (!ownerIds.length) return null;
  return CompanyInformation.findOne({
    where: { userId: { [Op.in]: ownerIds }, name: { [Op.ne]: null } },
    order: [["updatedAt", "DESC"]],
  });
};

export const getPublicBranding = async (req, res) => {
  try {
    const company = await getPrimaryIspCompany();

    return res.json({
      success: true,
      data: {
        name: company?.name || null,
        logo: company?.vendorLogo || null,
        slogan: company?.slogan || null,
        address: company?.address || null,
        whatsappNo: company?.whatsappNo || null,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.json({ success: false, message: error.toString() });
  }
};

export const getPublicIspPackages = async (req, res) => {
  try {
    const company = await getPrimaryIspCompany();
    if (!company) return res.json({ success: true, data: [] });

    const rows = await VendorPackage.findAll({
      where: { companyInformationId: company.id, showOnLanding: true },
      attributes: ["id", "name", "price", "resellerPrice", "packageType", "type", "profile", "rateLimit", "speed", "description", "features", "isPopular"],
      order: [["isPopular", "DESC"], ["price", "ASC"]],
      raw: true,
    });

    const data = rows.map((r) => {
      let features = r.features;
      if (typeof features === "string") {
        try { features = JSON.parse(features); } catch { features = []; }
      }
      return { ...r, features: features || [] };
    });

    return res.json({ success: true, data });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.json({ success: false, message: error.toString(), data: [] });
  }
};

export const getRegisterConfig = async (req, res) => {
  try {
    const { vendorCode } = req.params;

    // First, try to find in Vendor table
    const vendor = await Vendor.findOne({
      where: { vendorCode },
      include: [
        {
          model: CompanyInformation,
          attributes: ['registerFormConfig', 'name', 'vendorLogo', 'bannerImage', 'whatsappNo', 'userId']
        },
        {
          model: VendorMikrotik,
          attributes: ['name']
        }
      ]
    });

    let companyData = null;
    let isEnabled = false;
    let configFields = {};
    let configSettings = {};
    if (vendor && vendor.company_information?.registerFormConfig) {
      companyData = vendor;
      try {
        const parsed = JSON.parse(vendor.company_information.registerFormConfig);
        isEnabled = parsed.enabled || false;
        configFields = parsed.fields || {};
        configSettings = parsed.settings || {};
      } catch (e) {
        console.log('Error parsing config:', e);
      }
    }

    if (!vendor) {
      return res.json({
        success: false,
        message: "Vendor not found"
      });
    }

    // Merge fields carefully to not restore deleted optional fields, while keeping mandatory ones
    let finalFields = {};
    if (vendor.company_information?.registerFormConfig) {
      finalFields = { ...configFields };
      
      // Enforce truly mandatory fields
      const mandatoryKeys = ['name', 'whatsappNo', 'email', 'address'];
      mandatoryKeys.forEach(key => {
        if (!finalFields[key]) {
          finalFields[key] = defaultConfig.fields[key] || { enabled: true, required: true, label: key };
        } else {
          finalFields[key].enabled = true;
          finalFields[key].required = true;
        }
      });
    } else {
      finalFields = { ...defaultConfig.fields };
    }

    const config = {
      enabled: isEnabled,
      fields: finalFields,
      settings: { ...defaultConfig.settings, ...configSettings }
    };

    return res.json({
      success: true,
      data: {
        ...config,
        vendorCode: vendor?.vendorCode,
        companyName: vendor?.company_information?.name,
        companyLogo: vendor?.company_information?.vendorLogo,
        companyBanner: null,
        mikrotikName: vendor?.vendor_mikrotik?.name
      }
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getPublicPackages = async (req, res) => {
  try {
    const { vendorCode } = req.params;
    const { packageType = null } = req.query;

    const vendor = await Vendor.findOne({
      where: { vendorCode },
      attributes: ['id', 'companyInformationId', 'vendorMikrotikId'],
      include: [
        {
          model: CompanyInformation,
          attributes: ['registerFormConfig']
        }
      ]
    });

    if (!vendor) {
      return res.json({
        success: false,
        message: "Vendor not found"
      });
    }

    // Filter packages based on excludedPackages configuration if exists
    let excludedPackageIds = null;
    if (vendor.company_information?.registerFormConfig) {
      try {
        const parsed = JSON.parse(vendor.company_information.registerFormConfig);
        if (parsed.settings && Array.isArray(parsed.settings.excludedPackages) && parsed.settings.excludedPackages.length > 0) {
          excludedPackageIds = parsed.settings.excludedPackages;
        }
      } catch (e) {
        console.log('Error parsing registerFormConfig in getPublicPackages:', e);
      }
    }

    const whereCondition = {
      companyInformationId: vendor.companyInformationId,
      type: 'monthly'
    };

    if (packageType) {
      whereCondition.packageType = packageType;
    }

    if (excludedPackageIds) {
      whereCondition.id = {
        [Op.notIn]: excludedPackageIds
      };
    }

        const mappingRequired = packageType && packageType !== 'static';

        const packages = await VendorPackage.findAll({
      where: whereCondition,
      attributes: ['id', 'name', 'price', 'type', 'packageType'],
      include: [
        {
          model: MappingProfile,
          where: {
            vendorMikrotikId: vendor.vendorMikrotikId
          },
          required: mappingRequired
        }
      ],
      order: [['createdAt', 'DESC']],
    });

    return res.json({
      success: true,
      data: {
        count: packages.length,
        rows: packages,
      },
      whereCondition
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const getPublicRegions = async (req, res) => {
  try {
    const { vendorCode } = req.params;

    const vendor = await Vendor.findOne({
      where: { vendorCode },
      attributes: ['companyInformationId','id','userId']
    });

    if (!vendor) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }
    const regions = await VendorRegion.findAll({
      where: { companyInformationId: vendor.companyInformationId },
      attributes: ['id', 'name'],
      order: [['name', 'ASC']],
    });

    return res.json({
      success: true,
      data: {
        count: regions.length,
        rows: regions,
      }
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const getPublicSales = async (req, res) => {
  try {
    const { vendorCode } = req.params;

    const vendor = await Vendor.findOne({
      where: { vendorCode },
      include: [{
        model: CompanyInformation,
        attributes: ['id']
      }]
    });

    if (!vendor) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }

    // Get users with role sales/teknisi
    const Users = (await import('../../models/Users.js')).default;
    const UserPermissions = (await import('../../models/UserPermissions.js')).default;
    
    const salesUsers = await Users.findAll({
      include: [{
        model: UserPermissions,
        attributes: ['whatsappNo']
      }],
      where : {
        role: 'vendor',
        userId : vendor.userId
      },
      attributes: ['id', 'name', 'email', 'imageProfile','role','roleName'],
      order: [['name', 'ASC']]
    });

    return res.json({
      success: true,
      data: {
        count: salesUsers.length,
        rows: salesUsers.map(user => ({
          id: user.id,
          name: user.name,
          email: user.email,
          imageProfile: user.imageProfile,
          whatsappNo: user.user_permission?.whatsappNo,
          role: user.user_permission?.role,
          roleName: user.roleName
        }))
      }
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

/**
 * Build HTML description from registration form data
 */
const buildRegistrationDescription = (data) => {
  const formatPrice = (price) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0
    }).format(price || 0);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
      });
    } catch (e) {
      return dateStr;
    }
  };

  const rows = [];

  if (data.name) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Nama</td><td style="padding:4px 8px;">${data.name}</td></tr>`);
  if (data.whatsappNo) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">No. WhatsApp</td><td style="padding:4px 8px;">${data.whatsappNo}</td></tr>`);
  if (data.email) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Email</td><td style="padding:4px 8px;">${data.email}</td></tr>`);
  if (data.address) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Alamat</td><td style="padding:4px 8px;">${data.address}</td></tr>`);
  if (data.packageName) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Paket Layanan</td><td style="padding:4px 8px;">${data.packageName}</td></tr>`);
  if (data.packagePrice) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Harga Paket</td><td style="padding:4px 8px;">${formatPrice(data.packagePrice)} / Bulan</td></tr>`);
  if (data.regionName) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Wilayah</td><td style="padding:4px 8px;">${data.regionName}</td></tr>`);
  if (data.memberType) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Tipe Layanan</td><td style="padding:4px 8px;">${data.memberType.toUpperCase()}</td></tr>`);
  if (data.customerType) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Tipe Pelanggan</td><td style="padding:4px 8px;">${data.customerType}</td></tr>`);
  if (data.nik) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">NIK</td><td style="padding:4px 8px;">${data.nik}</td></tr>`);
  if (data.registeredDate) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Tanggal Daftar</td><td style="padding:4px 8px;">${formatDate(data.registeredDate)}</td></tr>`);
  if (data.installationDate) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Tanggal Instalasi</td><td style="padding:4px 8px;">${formatDate(data.installationDate)}</td></tr>`);
  if (data.installationFee) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Biaya Pasang</td><td style="padding:4px 8px;">${formatPrice(data.installationFee)}</td></tr>`);
  if (data.latitude && data.longitude) {
    const mapsLink = `https://www.google.com/maps/dir/?api=1&destination=${data.latitude},${data.longitude}`;
    rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Koordinat</td><td style="padding:4px 8px;"><a href="${mapsLink}" target="_blank" style="color:#2563eb;text-decoration:underline;">📍 Buka Petunjuk Arah di Google Maps</a> (${data.latitude}, ${data.longitude})</td></tr>`);
  }
  if (data.notes) rows.push(`<tr><td style="padding:4px 8px;font-weight:600;color:#374151;">Catatan</td><td style="padding:4px 8px;">${data.notes}</td></tr>`);

  // Build full payload for frontend "Simpan ke Pelanggan"
  const metaJson = JSON.stringify(data);

  return `
<h3>📋 Data Pendaftaran Pelanggan Baru</h3>
<table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;">
  ${rows.join('\n  ')}
</table>
<br/>
<p style="font-size:12px;color:#9ca3af;">Sumber: Pendaftaran Online | ${DateTime.now().toFormat('dd MMMM yyyy HH:mm')}</p>
  `.trim();
};

export const submitRegister = async (req, res) => {
  const db = await import("../../config/database.js");
  const transaction = await db.default.transaction();
  
  try {
    const {
      vendorCode,
      name,
      whatsappNo,
      email,
      address,
      vendorPackageId,
      vendorRegionId,
      notes,
      installationDate,
      registeredDate = DateTime.now().toFormat('yyyy-MM-dd'), // Auto-fill tanggal hari ini
      memberType,
      useRadius,
      nik,
      customerType,
      salesId,
      username,
      accountPassword,
      installationFee,
      latitude,
      longitude
    } = req.body;

    // Find vendor directly by vendorCode from Vendor table
    const vendor = await Vendor.findOne({
      where: { vendorCode },
      include: [{
        model: CompanyInformation,
        attributes: ['registerFormConfig', 'whatsappNo', 'userId']
      }]
    });

    if (!vendor) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: "Vendor not found"
      });
    }

    const company = vendor.company_information;

    // 0. Validation: Check if email or WhatsApp already registered
    if (email) {
      const existingUser = await Users.findOne({ where: { email } });
      if (existingUser) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          message: "Email sudah terdaftar!",
          error: [{ path: 'email', message: 'Email ini sudah terdaftar sebagai pengguna' }]
        });
      }
    }

    if (whatsappNo) {
      const existingMember = await Member.findOne({ where: { whatsappNo } });
      if (existingMember) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          message: "Nomor WhatsApp sudah terdaftar!",
          error: [{ path: 'whatsappNo', message: 'Nomor WhatsApp ini sudah terdaftar sebagai member' }]
        });
      }
    }

    let config = {
      enabled: false,
      settings: {
        notifyAdminWhatsapp: true,
        autoCreateMember: false
      }
    };
    
    if (company?.registerFormConfig) {
      try {
        config = { ...config, ...JSON.parse(company.registerFormConfig) };
      } catch (e) {
        console.log('Error parsing registerFormConfig:', e);
      }
    }

    if (!config.enabled) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "Form registration is disabled"
      });
    }

    // ===== MITRA REGISTRATION FLOW (scope=mitra) =====
    const registerScope = req.body.scope || req.query.scope || "customer";
    if (registerScope === "mitra") {
      const password = req.body.password || req.body.accountPassword;
      const validateData = [];
      if (!name) validateData.push({ path: "name", message: "Nama mitra wajib diisi" });
      if (!email) validateData.push({ path: "email", message: "Email wajib diisi" });
      if (!whatsappNo) validateData.push({ path: "whatsappNo", message: "Nomor WhatsApp wajib diisi" });
      if (!password) validateData.push({ path: "accountPassword", message: "Password wajib diisi" });
      if (validateData.length > 0) {
        await transaction.rollback();
        return res.status(400).json({ success: false, message: "SequelizeValidationError", error: validateData });
      }

      const ispId = company?.userId || vendor.userId;
      const salt = await bcrypt.genSalt();
      const newVendorCode = generateCodeCustomer(5);

      const userCreate = await Users.create({
        name,
        email,
        password: await bcrypt.hash(password, salt),
        role: "vendor",
        roleName: "Full Admin",
        referralCode: newVendorCode,
        verifiedAt: new Date(),
      }, { transaction });

      await UserPermissions.create({
        name: listPermissionIsp.filter((p) => !p.startsWith("mitra_")).join(","),
        whatsappNo,
        userId: userCreate.id,
      }, { transaction });

      await RekeningVendor.create({
        balance: 0,
        vendorPaymentType: "default",
        userId: userCreate.id,
      }, { transaction });

      const newCompany = await CompanyInformation.create({
        userId: userCreate.id,
        ispId,
        name,
        email,
        vendorCode: newVendorCode,
        whatsappNo,
        address: (address && String(address).trim()) || "-",
        timeZone: "Asia/Jakarta",
        status: 1,
      }, { transaction });

      await Vendor.create({
        userId: userCreate.id,
        name,
        vendorCode: newVendorCode,
        status: 1,
        companyInformationId: newCompany.id,
        timeZone: "Asia/Jakarta",
      }, { transaction });

      await transaction.commit();

      return res.json({
        success: true,
        message: "Pendaftaran mitra berhasil",
        data: { id: newCompany.id, vendorCode: newVendorCode },
      });
    }

    // ===== TASK MANAGEMENT FLOW =====
    
    // 1. Find or create TaskGroup "Instalasi Pelanggan" for this vendor
    let taskGroup = await TaskGroup.findOne({
      where: { 
        vendorId: vendor.id, 
        title: 'Instalasi Pelanggan' 
      }
    });

    if (!taskGroup) {
      // Count existing groups to set indexGroup
      const groupCount = await TaskGroup.count({ where: { vendorId: vendor.id } });
      
      taskGroup = await TaskGroup.create({
        title: 'Instalasi Pelanggan',
        description: 'Task otomatis dari pendaftaran pelanggan baru melalui form registrasi online',
        vendorId: vendor.id,
        transDate: DateTime.now().toFormat('yyyy-MM-dd'),
        indexGroup: groupCount,
      }, { transaction });
    }

    // 2. Get "Pending" status
    const pendingStatus = await StatusTask.findOne({
      where: { name: 'Pending', userId: null }
    });

    // 3. Resolve package & region names for the description
    let packageName = null;
    let packagePrice = null;
    let regionName = null;

    if (vendorPackageId) {
      const pkg = await VendorPackage.findByPk(vendorPackageId, { attributes: ['name', 'price'] });
      if (pkg) {
        packageName = pkg.name;
        packagePrice = pkg.price;
      }
    }

    if (vendorRegionId) {
      const { default: VendorRegion } = await import("../../models/VendorRegion.js");
      const region = await VendorRegion.findByPk(vendorRegionId, { attributes: ['name'] });
      if (region) {
        regionName = region.name;
      }
    }

    // 4. Build rich description
    const description = buildRegistrationDescription({
      name, whatsappNo, email, address,
      packageName, packagePrice, regionName,
      memberType, customerType, nik,
      registeredDate, installationDate, installationFee,
      latitude, longitude, notes,
      vendorPackageId, vendorRegionId,
      useRadius, username, accountPassword, salesId
    });

    // 5. Create the task
    const formatToDate = (val) => {
      if (!val) return null;
      // Try ISO first
      let dt = DateTime.fromISO(val);
      if (!dt.isValid) {
        // Fallback to JS Date parsing for strings like "Mon Apr 13 2026..."
        const d = new Date(val);
        if (!isNaN(d.getTime())) {
          dt = DateTime.fromJSDate(d);
        }
      }
      return dt.isValid ? dt.toFormat('yyyy-MM-dd') : null;
    };

    const task = await TaskManagement.create({
      taskGroupId: taskGroup.id,
      title: `Instalasi Pelanggan - ${name}`,
      description,
      priority: 'Sedang',
      statusTaskId: pendingStatus ? pendingStatus.id : null,
      dueDate: formatToDate(installationDate),
      transDate: DateTime.now().toFormat('yyyy-MM-dd'),
      taskType: 'registration',
      registrationData: {
        ...req.body, // original body
        vendorId: vendor.id,
        vendorMikrotikId: vendor.vendorMikrotikId,
        packageName,
        packagePrice,
        regionName
      }
    }, { transaction });

    // 6. Handle file uploads (housePhoto & documents)
    const uploadedAttachments = [];
    let housePhotoData = null;

    if (req.files) {
      // House Photo
      if (req.files.housePhoto) {
        const file = req.files.housePhoto;
        try {
          const uploadResult = await uploadToGallery(file.tempFilePath, file.name, file.mimetype);
          if (uploadResult.success) {
            const attachment = await TaskAttachments.create({
              fileName: file.name,
              filePath: uploadResult.url,
              fileType: file.mimetype,
              fileSize: file.size,
              fileUrl: uploadResult.url,
              previewUrl: uploadResult.url,
              taskManagementId: task.id,
              uploadedBy: null,
            }, { transaction });
            uploadedAttachments.push(attachment);
            housePhotoData = {
              fileName: file.name,
              fileUrl: uploadResult.url,
              fileType: file.mimetype,
              fileSize: file.size
            };
          }
        } catch (uploadError) {
          console.log('House photo upload error:', uploadError);
        }
      }

      // Documents (multiple)
      const docKeys = Object.keys(req.files).filter(key => key.startsWith('documents'));
      const documentDatas = [];
      for (const key of docKeys) {
        const file = req.files[key];
        try {
          const uploadResult = await uploadToGallery(file.tempFilePath, file.name, file.mimetype);
          if (uploadResult.success) {
            const attachment = await TaskAttachments.create({
              fileName: file.name,
              filePath: uploadResult.url,
              fileType: file.mimetype,
              fileSize: file.size,
              fileUrl: uploadResult.url,
              previewUrl: uploadResult.url,
              taskManagementId: task.id,
              uploadedBy: null,
            }, { transaction });
            uploadedAttachments.push(attachment);
            documentDatas.push({
              fileName: file.name,
              fileUrl: uploadResult.url,
              fileType: file.mimetype,
              fileSize: file.size
            });
          }
        } catch (uploadError) {
          console.log('Document upload error:', uploadError);
        }
      }

      // Update registrationData dengan file info
      if (housePhotoData || documentDatas.length > 0) {
        await task.update({
          registrationData: {
            ...task.registrationData,
            housePhoto: housePhotoData,
            documents: documentDatas
          }
        }, { transaction });
        console.log('[registerController] File info saved to registrationData:', {
          housePhoto: housePhotoData,
          documents: documentDatas
        });
      }
    }

    // Emit socket event untuk badge notification
    SocketIo.emit('task_created', {
      taskId: task.id,
      taskGroupId: taskGroup.id,
      title: task.title,
      createdAt: new Date().toISOString()
    });

    // 6. Handle automatic technician assignment
    const assignedTechnicianIds = config.settings.assignedTechnicians || [];
    if (assignedTechnicianIds.length > 0) {
      const assignments = assignedTechnicianIds.map(userId => ({
        taskManagementId: task.id,
        userId: userId
      }));
      await TaskAsignUser.bulkCreate(assignments, { transaction });
    }

    await transaction.commit();

    // 7. Emit socket event for realtime update on vendor dashboard
    try {
      const fullTask = await TaskManagement.findOne({
        where: { id: task.id },
        include: [
          { model: StatusTask },
          { model: TaskAttachments },
        ],
      });
      SocketIo.emit(`task_created_${taskGroup.id}`, fullTask);
    } catch (socketErr) {
      console.log('Socket emit error:', socketErr);
    }

    // 8. WhatsApp notification to admin & assigned technicians
    if (config.settings.notifyAdminWhatsapp) {
      try {
        const { default: WhatsappClient } = await import("../../helper/WhatsapClient.js");

        let customWaToken = process.env.ACCESS_TOKEN_WA;
        let deviceType = null;
        if (config.settings.whatsappDeviceId) {
          const device = await WhatsappModule.findByPk(config.settings.whatsappDeviceId);
          if (device && device.token) {
            customWaToken = device.token;
            deviceType = device.deviceType;
          }
        }

        // Fallback: lookup deviceType from token if not determined from whatsappDeviceId
        if (!deviceType && customWaToken) {
          const deviceByToken = await WhatsappModule.findOne({ where: { token: customWaToken } });
          if (deviceByToken) {
            deviceType = deviceByToken.deviceType;
          }
        }

        // Build template name for official Meta WABA devices
        let registrationTemplate = null;
        if (deviceType === 'waba_official') {
          registrationTemplate = 'pendaftaran';
        }

        const messageText = `📢 *PENDAFTARAN PELANGGAN BARU!*

Nama: ${name}
No. WhatsApp: ${whatsappNo}
${email ? `Email: ${email}` : ''}
${address ? `Alamat: ${address}` : ''}
${packageName ? `Paket: ${packageName}` : ''}
${installationDate ? `Tgl Instalasi: ${installationDate}` : ''}
${notes ? `Catatan: ${notes}` : ''}

📋 Task instalasi telah dibuat otomatis di dashboard ISP.
Silakan cek menu Manajemen Tugas → Instalasi Pelanggan.`;

        // Prepare targets
        const targets = [];

        const buildTarget = (number, message, params) => {
          const target = { number, message };
          if (registrationTemplate) {
            target.template = registrationTemplate;
            if (params) {
              target.parameters = params;
            }
          }
          return target;
        };

        // Target: Admin
        if (company.whatsappNo) {
          targets.push(buildTarget(company.whatsappNo, messageText));
        }

        // Target: Assigned Technicians
        if (assignedTechnicianIds.length > 0) {
          const techs = await Users.findAll({
            where: { id: assignedTechnicianIds },
            include: [{
              model: UserPermissions,
              attributes: ['whatsappNo']
            }]
          });
          techs.forEach(tech => {
            const waNumber = tech.user_permission?.whatsappNo;
            if (waNumber) {
              targets.push(buildTarget(
                waNumber,
                `📢 *PENUGASAN INSTALASI BARU!*\n\nHalo *${tech.name}*, Anda telah ditugaskan untuk menangani instalasi pendaftaran baru:\n\n${messageText}`
              ));
            }
          });
        }

        if (targets.length > 0) {
          await WhatsappClient.sendMessage(targets, customWaToken);
        }
      } catch (waError) {
        console.log('WhatsApp notification error:', waError);
      }
    }

    return res.json({
      success: true,
      message: "Pendaftaran berhasil diajukan! Task instalasi telah dibuat.",
      data: {
        taskId: task.id,
        taskGroupId: taskGroup.id,
        name: name,
        status: 'Menunggu Proses Instalasi'
      }
    });
  } catch (error) {
    await transaction.rollback();
    console.log(error);
    Sentry.captureException(error);
    
    if (error.name === 'SequelizeValidationError') {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: error.errors.map(item => ({
          message: item.message,
          path: item.path
        }))
      });
    }
    
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const seoFormPage = async (req, res) => {
  try {
    const vendorCode = req.query.code || req.query.vendorCode;
    const frontendUrl = process.env.FRONTEND_URL || "https://billing.mybridge.co.id";

    if (!vendorCode) {
      return res.redirect(frontendUrl);
    }

    const vendor = await Vendor.findOne({
      where: { vendorCode },
      include: [
        {
          model: CompanyInformation,
          attributes: ["name", "vendorLogo", "bannerImage"],
        },
      ],
    });

    if (!vendor) {
      return res.redirect(frontendUrl);
    }

    const companyName = vendor.company_information?.name || "ISP";
    const vendorLogo = vendor.company_information?.vendorLogo || `${frontendUrl}/img/logo.png`;
    const description = `Pendaftaran Layanan Internet ${companyName}. Silakan isi form pendaftaran online untuk berlangganan layanan internet cepat, stabil, dan terjangkau.`;

    const pageUrl = `${frontendUrl}/register/${vendorCode}`;

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Form Pendaftaran Layanan Internet - ${companyName}</title>
    
    <!-- SEO Meta Tags -->
    <meta name="description" content="${description}">
    <meta name="robots" content="index, follow">
    
    <!-- Open Graph / Facebook -->
    <meta property="og:type" content="website">
    <meta property="og:url" content="${pageUrl}">
    <meta property="og:title" content="Form Pendaftaran Layanan Internet - ${companyName}">
    <meta property="og:description" content="${description}">
    <meta property="og:image" content="${vendorLogo}">
    <meta property="og:image:width" content="200">
    <meta property="og:image:height" content="200">
    
    <!-- Twitter -->
    <meta name="twitter:card" content="summary">
    <meta name="twitter:url" content="${pageUrl}">
    <meta name="twitter:title" content="Form Pendaftaran Layanan Internet - ${companyName}">
    <meta name="twitter:description" content="${description}">
    <meta name="twitter:image" content="${vendorLogo}">
    
    <!-- Favicon -->
    <link rel="icon" href="${vendorLogo}">
    <link rel="apple-touch-icon" href="${vendorLogo}">
    
    <!-- Redirect to actual page -->
    <meta http-equiv="refresh" content="0; url=${pageUrl}">
</head>
<body>
    <p>Redirecting to <a href="${pageUrl}">${companyName}</a>...</p>
</body>
</html>`;

    res.set("Content-Type", "text/html");
    return res.send(html);
  } catch (error) {
    console.error("SEO Form Page Error:", error);
    const frontendUrl = process.env.FRONTEND_URL || "https://billing.mybridge.co.id";
    const vendorCode = req.query.code || req.query.vendorCode || "";
    return res.redirect(
      vendorCode ? `${frontendUrl}/register/${vendorCode}` : frontendUrl
    );
  }
};

export default router;


