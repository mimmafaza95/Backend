import { Op } from "sequelize";
import VendorPackage from "../../models/VendorPackage.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import MappingProfile from "../../models/MappingProfile.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import * as Sentry from "@sentry/node";
import { installSessionScripts } from "../../helper/generateSessionScript.js";

// Tanam script riwayat up/down ke router yang dimapping paket ini (fire & forget).
const triggerInstallSessionScripts = (mappingProfile) => {
  const ids = [
    ...new Set(
      (mappingProfile || []).map((mp) => mp.vendorMikrotikId).filter(Boolean),
    ),
  ];
  ids.forEach((id) => {
    installSessionScripts(id).catch(() => {});
  });
};

const getCompany = async (userId) => {
  return CompanyInformation.findOne({ where: { userId } });
};

export const getIspPackageList = async (req, res) => {
  try {
    const { page = null, pageSize = 10, search = "", type = null } = req.query;
    const company = await getCompany(req.userId);
    if (!company) return res.json({ success: false, message: "Company not found" });

    let where = { companyInformationId: company.id };
    if (search) where.name = { [Op.like]: `%${search}%` };
    if (type) where.packageType = { [Op.in]: type.split(",") };

    const allWhere = {
      where,
      order: [["createdAt", "DESC"]],
      include: [{ model: MappingProfile, required: false }],
    };
    if (page) { allWhere.limit = Number(pageSize); allWhere.offset = (Number(page) - 1) * Number(pageSize); }

    const count = await VendorPackage.count({ where });
    const rows = await VendorPackage.findAll(allWhere);

    return res.json({ success: true, data: { count, rows } });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const createIspPackage = async (req, res) => {
  try {
    const { name, price, packageType, resellerPrice, type, mappingProfile, speed, description, features, isPopular, showOnLanding } = req.body;
    const company = await getCompany(req.userId);
    if (!company) return res.status(400).json({ success: false, message: "Company not found" });

    if (!mappingProfile?.length) {
      return res.status(400).json({ success: false, message: "mapping profile wajib di isi setidaknya 1 profile." });
    }

    const pkg = await VendorPackage.create({
      name,
      packageType,
      price,
      resellerPrice: resellerPrice || 0,
      type: type || 'monthly',
      speed: speed || null,
      description: description || null,
      features: features || [],
      isPopular: !!isPopular,
      showOnLanding: showOnLanding !== false,
      companyInformationId: company.id,
    });

    await MappingProfile.bulkCreate(
      mappingProfile.map(mp => ({
        vendorPackageId: pkg.id,
        profile: mp.profile,
        profileId: mp.profileId,
        vendorMikrotikId: mp.vendorMikrotikId || null,
      }))
    );

    triggerInstallSessionScripts(mappingProfile);

    return res.status(201).json({ success: true, message: "Paket berhasil ditambahkan", data: pkg });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const updateIspPackage = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await getCompany(req.userId);
    if (!company) return res.status(400).json({ success: false, message: "Company not found" });

    const pkg = await VendorPackage.findOne({ where: { id, companyInformationId: company.id } });
    if (!pkg) return res.status(404).json({ success: false, message: "Paket tidak ditemukan" });

    const { name, price, packageType, resellerPrice, type, mappingProfile, speed, description, features, isPopular, showOnLanding } = req.body;
    await pkg.update({
      name,
      packageType,
      price,
      resellerPrice: resellerPrice || 0,
      type: type || 'monthly',
      speed: speed || null,
      description: description || null,
      features: features || [],
      isPopular: !!isPopular,
      showOnLanding: showOnLanding !== false,
    });

    if (mappingProfile) {
      await MappingProfile.destroy({ where: { vendorPackageId: pkg.id } });
      await MappingProfile.bulkCreate(
        mappingProfile.map(mp => ({
          vendorPackageId: pkg.id,
          profile: mp.profile,
          profileId: mp.profileId,
          vendorMikrotikId: mp.vendorMikrotikId || null,
        }))
      );
      triggerInstallSessionScripts(mappingProfile);
    }

    return res.json({ success: true, message: "Paket berhasil diupdate", data: pkg });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const getAllMappingProfileIsp = async (req, res) => {
  try {
    const getMapping = await MappingProfile.findAll({
      include: {
        model: VendorMikrotik,
        where: { userId: req.userId },
        attributes: ["id", "name", "model"],
      },
    });

    return res.json({ success: true, data: getMapping });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const deleteIspPackage = async (req, res) => {
  try {
    const { id } = req.params;
    const company = await getCompany(req.userId);
    if (!company) return res.status(400).json({ success: false, message: "Company not found" });

    const pkg = await VendorPackage.findOne({ where: { id, companyInformationId: company.id } });
    if (!pkg) return res.status(404).json({ success: false, message: "Paket tidak ditemukan" });

    await MappingProfile.destroy({ where: { vendorPackageId: pkg.id } });
    await pkg.destroy();

    return res.json({ success: true, message: "Paket berhasil dihapus" });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};
