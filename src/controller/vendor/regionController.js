import { Op, Sequelize } from "sequelize";
import axios from "axios";
import CompanyInformation from "../../models/CompanyInformation.js";
import VendorRegion from "../../models/VendorRegion.js";
import * as Sentry from "@sentry/node";

const BIG_BASE_URL =
  "https://kspservices.big.go.id/satupeta/rest/services/PUBLIK/BATAS_WILAYAH/MapServer";

const BOUNDARY_LEVELS = {
  kecamatan: {
    layer: 3,
    nameField: "wadmkc",
    parentField: "wadmkk",
    provinceField: "wadmpr",
    codeField: "kdcbps",
  },
  kabupaten: {
    layer: 2,
    nameField: "wadmkk",
    parentField: null,
    provinceField: "wadmpr",
    codeField: "kdbbps",
  },
};

const getBoundsCenter = (geoJson) => {
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  const walk = (coords) => {
    if (typeof coords[0] === "number") {
      const [lng, lat] = coords;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      return;
    }
    coords.forEach(walk);
  };
  (geoJson?.features || []).forEach((f) => {
    if (f?.geometry?.coordinates) walk(f.geometry.coordinates);
  });
  if (!Number.isFinite(minLat) || !Number.isFinite(minLng)) return null;
  return { latitude: (minLat + maxLat) / 2, longitude: (minLng + maxLng) / 2 };
};

const ownCompanyId = async (req) => {
  const own = await CompanyInformation.findOne({
    where: { userId: req.userId },
    attributes: ["id"],
    raw: true,
  });
  return own?.id || null;
};

export const getRegionList = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 10,
      search = "",
      orderBy = "createdAt",
      sortBy = "DESC",
    } = req.query;

    const companyId = await ownCompanyId(req);
    if (!companyId) return res.json({ success: true, data: { rows: [], count: 0 } });

    const whereCondition = { companyInformationId: companyId };
    if (search) whereCondition.name = { [Op.like]: `%${search}%` };

    if (
      req.userChildId &&
      req.roleName !== "Full Admin" &&
      req.regionAccessList
    ) {
      whereCondition.id = { [Op.in]: req.regionAccessList.split(",") };
    }

    const { rows, count } = await VendorRegion.findAndCountAll({
      where: whereCondition,
      order: [[orderBy, sortBy]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
      attributes: [
        "id", "name", "latitude", "longitude", "regionType", "regionCode",
        "regionParent", "companyInformationId", "createdAt", "updatedAt",
        [
          Sequelize.literal(
            "(SELECT COUNT(*) FROM member WHERE member.vendorRegionId = vendor_region.id)",
          ),
          "totalMember",
        ],
      ],
    });

    return res.json({ success: true, data: { rows, count } });
  } catch (error) {
    Sentry.captureException(error);
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const getRegionDetail = async (req, res) => {
  try {
    const companyId = await ownCompanyId(req);
    const data = await VendorRegion.findOne({
      where: { id: req.params.id, companyInformationId: companyId },
    });
    if (!data) return res.status(404).json({ success: false, message: "Wilayah tidak ditemukan" });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const getRegionMap = async (req, res) => {
  try {
    const companyId = await ownCompanyId(req);
    if (!companyId) return res.json({ success: true, data: [] });

    const whereCondition = { companyInformationId: companyId };
    if (req.userChildId && req.roleName !== "Full Admin" && req.regionAccessList) {
      whereCondition.id = { [Op.in]: req.regionAccessList.split(",") };
    }

    const data = await VendorRegion.findAll({
      where: whereCondition,
      order: [["name", "ASC"]],
      attributes: [
        "id", "name", "latitude", "longitude", "regionType", "regionCode", "regionParent", "geoJson",
        [
          Sequelize.literal(
            "(SELECT COUNT(*) FROM member WHERE member.vendorRegionId = vendor_region.id)",
          ),
          "totalMember",
        ],
      ],
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const searchBoundary = async (req, res) => {
  try {
    const { q = "", level = "kecamatan" } = req.query;
    if (!q || q.trim().length < 3) return res.json({ success: true, data: [] });

    const config = BOUNDARY_LEVELS[level] || BOUNDARY_LEVELS.kecamatan;
    const safeQuery = q.trim().replace(/'/g, "''");
    const where = `UPPER(${config.nameField}) LIKE UPPER('%${safeQuery}%')`;
    const outFields = ["objectid", config.nameField, config.parentField, config.provinceField, config.codeField]
      .filter(Boolean)
      .join(",");

    const { data } = await axios.get(`${BIG_BASE_URL}/${config.layer}/query`, {
      params: {
        where,
        outFields,
        returnGeometry: false,
        orderByFields: config.nameField,
        resultRecordCount: 20,
        f: "json",
      },
      timeout: 15000,
    });

    const seen = new Set();
    const rows = [];
    (data.features || []).forEach((feature) => {
      const attr = feature.attributes;
      const name = attr[config.nameField];
      const parent = config.parentField ? attr[config.parentField] : null;
      const key = `${name}__${parent}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push({
        objectid: attr.objectid,
        name,
        parent,
        province: attr[config.provinceField],
        code: attr[config.codeField],
        level,
      });
    });

    return res.json({ success: true, data: rows });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const getBoundary = async (req, res) => {
  try {
    const { objectid, level = "kecamatan" } = req.query;
    if (!objectid) return res.status(400).json({ success: false, message: "objectid wajib di isi" });

    const config = BOUNDARY_LEVELS[level] || BOUNDARY_LEVELS.kecamatan;
    const outFields = [config.nameField, config.parentField, config.provinceField, config.codeField]
      .filter(Boolean)
      .join(",");

    const { data } = await axios.get(`${BIG_BASE_URL}/${config.layer}/query`, {
      params: {
        where: `objectid=${Number(objectid)}`,
        outFields,
        returnGeometry: true,
        outSR: 4326,
        geometryPrecision: 5,
        f: "geojson",
      },
      timeout: 30000,
    });

    if (!data?.features?.length) {
      return res.status(404).json({ success: false, message: "Batas wilayah tidak ditemukan" });
    }

    const feature = data.features[0];
    const center = getBoundsCenter(data);
    return res.json({
      success: true,
      data: {
        geoJson: data,
        name: feature.properties[config.nameField],
        parent: config.parentField ? feature.properties[config.parentField] : null,
        province: feature.properties[config.provinceField],
        code: feature.properties[config.codeField],
        level,
        latitude: center?.latitude ?? null,
        longitude: center?.longitude ?? null,
      },
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const createRegion = async (req, res) => {
  const { name, latitude, longitude, regionType, regionCode, regionParent, geoJson } = req.body;
  try {
    const companyId = await ownCompanyId(req);

    const checkRegion = await VendorRegion.findOne({
      where: { name, companyInformationId: companyId },
    });
    if (checkRegion) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: [{ path: "name", message: `Wilayah dengan nama ${name} sudah terdaftar` }],
      });
    }

    await VendorRegion.build({ name }).validate();

    const create = await VendorRegion.create({
      name,
      companyInformationId: companyId,
      latitude: latitude || null,
      longitude: longitude || null,
      regionType: regionType || null,
      regionCode: regionCode || null,
      regionParent: regionParent || null,
      geoJson: geoJson && typeof geoJson === "object" ? JSON.stringify(geoJson) : geoJson || null,
    });

    return res.json({ success: true, message: "Wilayah berhasil di buat", data: create });
  } catch (error) {
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: error.errors.map((item) => ({ message: item.message, path: item.path })),
      });
    }
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const updateRegion = async (req, res) => {
  const { name, latitude, longitude, regionType, regionCode, regionParent, geoJson } = req.body;
  const regionId = req.params.id;
  try {
    const companyId = await ownCompanyId(req);

    const getRegion = await VendorRegion.findByPk(regionId);
    if (!getRegion) return res.status(400).json({ success: false, message: "Wilayah tidak di temukan" });

    const checkRegion = await VendorRegion.findOne({
      where: { name, id: { [Op.not]: Number(regionId) }, companyInformationId: companyId },
    });
    if (checkRegion) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: [{ path: "name", message: `Wilayah dengan nama ${name} sudah terdaftar` }],
      });
    }

    await VendorRegion.build({ name }).validate();

    const updatePayload = { name };
    if (latitude !== undefined) updatePayload.latitude = latitude || null;
    if (longitude !== undefined) updatePayload.longitude = longitude || null;
    if (regionType !== undefined) updatePayload.regionType = regionType || null;
    if (regionCode !== undefined) updatePayload.regionCode = regionCode || null;
    if (regionParent !== undefined) updatePayload.regionParent = regionParent || null;
    if (geoJson !== undefined) {
      updatePayload.geoJson = geoJson && typeof geoJson === "object" ? JSON.stringify(geoJson) : geoJson || null;
    }

    await VendorRegion.update(updatePayload, { where: { id: regionId } });
    return res.json({ success: true, message: "Wilayah berhasil di ubah." });
  } catch (error) {
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: error.errors.map((item) => ({ message: item.message, path: item.path })),
      });
    }
    return res.status(400).json({ success: false, message: error.toString() });
  }
};

export const deleteRegion = async (req, res) => {
  try {
    const companyId = await ownCompanyId(req);
    await VendorRegion.destroy({ where: { id: req.params.id, companyInformationId: companyId } });
    return res.json({ success: true, message: "Wilayah berhasil di hapus" });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.toString() });
  }
};
