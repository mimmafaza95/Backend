import * as Sentry from "@sentry/node";
import db from "../../config/database.js";
import VendorRadius from "../../models/VendorRadius.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { decryptData } from "../../helper/HelperAll.js";
import { Op } from "sequelize";
import RadiusAuthLog from "../../models/RadiusAuthLog.js";
import RadiusServerIp from "../../models/RadiusServerIp.js";
import UserPermissions from "../../models/UserPermissions.js";

export const getRadius = async (req, res) => {
  try {

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req.userChildId || req.userId,
      },
    });

    if (!getPermission) {
      return res.json({
        success: false,
        message: "Anda tidak memiliki akses",
      });
    }

    const getVendor = await Vendor.findAll({
      where: {
        vendorMikrotikId : {
          [Op.in] : String(getPermission.mikrotikAccessList).split(',').map((item) => Number(item))
        }
      },
      include: {
        model: VendorMikrotik,
      },
    });

    const radius = await VendorRadius.findAll({
      include: {
        model: Vendor,
        attributes: ["id", "name", "vendorMikrotikId"],
        where: {
          userId: req.userId,
        },
        include: {
          model: VendorMikrotik,
        },
      },
    });

    let output = [];
    for (let i = 0; i < getVendor.length; i++) {
      const element = getVendor[i];
      let find = radius.find((val) => val.vendorId == element.id);
      if (find) {
        find.dataValues.vendor.dataValues.vendor_mikrotik.dataValues.host =
          decryptData(find.vendor.vendor_mikrotik.host);
        find.dataValues.vendor.dataValues.vendor_mikrotik.dataValues.port =
          decryptData(find.vendor.vendor_mikrotik.port);
        output.push(find);
      } else {
        output.push({
          id: null,
          serverName: null,
          mikrotikIp: null,
          secret: null,
          createdAt: null,
          updatedAt: null,
          vendorId: null,
          vendor: {
            id: element.id,
            name: element.name,
            vendorMikrotikId: element.vendorMikrotikId,
            vendor_mikrotik: {
              id: element.vendor_mikrotik.id,
              name: element.vendor_mikrotik.name,
              host: decryptData(element.vendor_mikrotik.host),
              ip: decryptData(element.vendor_mikrotik.ip),
              port: decryptData(element.vendor_mikrotik.port),
              accessType: element.vendor_mikrotik.accessType,
            },
          },
        });
      }
    }

    return res.json({
      success: true,
      data: output,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const saveRadius = async (req, res) => {
  try {
    const { serverName, mikrotikIp, vendorId, secret } = req.body;
    const cekRadius = await VendorRadius.findOne({
      where: {
        vendorId: req.body.vendorId,
      },
    });

    if (cekRadius) {
      await VendorRadius.update(
        {
          mikrotikIp,
          serverName,
          secret,
        },
        {
          where: {
            vendorId: vendorId,
          },
        },
      );
    } else {
      await VendorRadius.create({
        serverName,
        vendorId,
        mikrotikIp,
        secret,
      });
    }
    return res.json({
      success: true,
      message: "Server radius berhasil di buat",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error["name"],
        error: error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const getRadiusLogs = async (req, res) => {
  try {
    const { limit = 20, offset = 0, search = "" } = req.query;

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req.userChildId || req.userId,
      },
    });

    if (!getPermission) {
      return res.json({
        success: false,
        message: "Anda tidak memiliki akses",
      });
    }

    const vendors = await Vendor.findAll({
      where: {
        vendorMikrotikId: {
          [Op.in]: String(getPermission.mikrotikAccessList)
            .split(",")
            .map((item) => Number(item)),
        },
      },
      attributes: ["id"],
    });

    if (!vendors) {
      return res.json({
        success: false,
        message: "Anda tidak memiliki akses",
      });
    }

    const vendorIds = vendors.map((v) => v.id);

    const whereCondition = {
      vendorId: vendorIds,
    };

    if (search) {
      whereCondition[Op.or] = [
        { username: { [Op.like]: `%${search}%` } },
        { nasIp: { [Op.like]: `%${search}%` } },
        { callingStationId: { [Op.like]: `%${search}%` } },
      ];
    }

    const logs = await RadiusAuthLog.findAndCountAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
      limit: parseInt(limit),
      offset: parseInt(offset),
    });

    return res.json({
      success: true,
      data: logs.rows,
      total: logs.count,
    });
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

const isValidIpv4 = (value) => {
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
};

export const getRadiusServerIps = async (req, res) => {
  try {
    const rows = await RadiusServerIp.findAll({
      order: [
        ["isDefault", "DESC"],
        ["createdAt", "ASC"],
      ],
    });
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const createRadiusServerIp = async (req, res) => {
  try {
    const ip = String(req.body.ip || "").trim();
    if (!isValidIpv4(ip)) {
      return res.status(400).json({ success: false, message: "Format IP tidak valid" });
    }
    const exists = await RadiusServerIp.findOne({ where: { ip } });
    if (exists) {
      return res.status(400).json({ success: false, message: "IP sudah terdaftar" });
    }
    const total = await RadiusServerIp.count();
    const row = await RadiusServerIp.create({
      ip,
      isDefault: total === 0,
      updatedBy: req.userId,
    });
    return res.json({
      success: true,
      message: "IP server radius berhasil ditambahkan",
      data: row,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const updateRadiusServerIp = async (req, res) => {
  try {
    const row = await RadiusServerIp.findByPk(req.params.id);
    if (!row) {
      return res.status(404).json({ success: false, message: "IP tidak ditemukan" });
    }
    const ip = String(req.body.ip || "").trim();
    if (!isValidIpv4(ip)) {
      return res.status(400).json({ success: false, message: "Format IP tidak valid" });
    }
    const exists = await RadiusServerIp.findOne({
      where: { ip, id: { [Op.ne]: row.id } },
    });
    if (exists) {
      return res.status(400).json({ success: false, message: "IP sudah terdaftar" });
    }
    await row.update({ ip, updatedBy: req.userId });
    return res.json({
      success: true,
      message: "IP server radius berhasil diperbarui",
      data: row,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const setDefaultRadiusServerIp = async (req, res) => {
  try {
    const row = await RadiusServerIp.findByPk(req.params.id);
    if (!row) {
      return res.status(404).json({ success: false, message: "IP tidak ditemukan" });
    }
    await db.transaction(async (transaction) => {
      await RadiusServerIp.update(
        { isDefault: false },
        { where: {}, transaction },
      );
      await RadiusServerIp.update(
        { isDefault: true, updatedBy: req.userId },
        { where: { id: row.id }, transaction },
      );
    });
    return res.json({ success: true, message: "IP default berhasil diatur" });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const deleteRadiusServerIp = async (req, res) => {
  try {
    const total = await RadiusServerIp.count();
    if (total <= 1) {
      return res
        .status(400)
        .json({ success: false, message: "Tidak bisa menghapus IP terakhir" });
    }
    const row = await RadiusServerIp.findByPk(req.params.id);
    if (!row) {
      return res.status(404).json({ success: false, message: "IP tidak ditemukan" });
    }
    await db.transaction(async (transaction) => {
      await row.destroy({ transaction });
      if (row.isDefault) {
        const next = await RadiusServerIp.findOne({
          order: [["createdAt", "ASC"]],
          transaction,
        });
        if (next) await next.update({ isDefault: true }, { transaction });
      }
    });
    return res.json({ success: true, message: "IP server radius berhasil dihapus" });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
