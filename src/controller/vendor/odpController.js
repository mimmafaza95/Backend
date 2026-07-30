import { Op } from "sequelize";
import VendorOdp from "../../models/vendorOdp.js";
import SnmpDevice from "../../models/SnmpDevice.js";
import * as Sentry from "@sentry/node";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import { uploadToGallery, deleteFromGallery } from "../../helper/GalleryHelper.js";
import Vendor from "../../models/Vendor.js";
import UserPermissions from "../../models/UserPermissions.js";
import db from "../../config/database.js";

export const getListODp = async (req, res) => {
  try {
    const {
      page = null,
      pageSize = null,
      search = null,
      field = null,
      mikrotikId = null,
      type = null,
    } = req.query;

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req?.["userChildId"] ? req.userChildId : req.userId,
      },
    });

    let whereMikrotik = {};
    const authorizedMikrotiks = getPermission?.mikrotikAccessList
      ? getPermission.mikrotikAccessList.split(",").map((item) => Number(item))
      : [];

    if (mikrotikId) {
      const requestedId = Number(mikrotikId);
      if (authorizedMikrotiks.includes(requestedId)) {
        whereMikrotik["vendorMikrotikId"] = requestedId;
      } else {
        // Requested an ID that they don't have access to
        console.warn(`[ODP Security] User ${req.userId} attempted to access unauthorized Mikrotik ID: ${requestedId}`);
        whereMikrotik["vendorMikrotikId"] = -1; // Force empty result
      }
    } else {
      whereMikrotik["vendorMikrotikId"] = {
        [Op.in]: authorizedMikrotiks.length > 0 ? authorizedMikrotiks : [0],
      };
    }

    let whereCondition = {
      where: {
        ...whereMikrotik,
        ...(type ? { type } : {}),
      },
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
        {
          model: SnmpDevice,
          attributes: ["id", "name", "ipAddress", "deviceType", "vendor"],
        },
      ],
    };

    if (field) {
      whereCondition["attributes"] = field.split(",");
    }

    if (search) {
      whereCondition["where"] = {
        [Op.or]: {
          name: {
            [Op.like]: `%${search}%`,
          },
          totalPort: {
            [Op.like]: `%${search}%`,
          },
          portUsed: {
            [Op.like]: `%${search}%`,
          },
        },
        ...(type ? { type } : {}),
        ...whereMikrotik,
      };
    }
    let data = {
      rows: [],
    };

    if (pageSize) {
      data["count"] = await VendorOdp.count({
        where: whereCondition.where,
      });
      whereCondition.limit = Number(pageSize);
      whereCondition.offset = (Number(page) - 1) * Number(pageSize);
      data["rows"] = await VendorOdp.findAll(whereCondition);
    } else {
      data["rows"] = await VendorOdp.findAll(whereCondition);
    }

    // NEW: Fetch independent members (Hotspot/Parallel) who have coordinates
    // but are NOT linked to any ODP, or have a parent member relation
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
          where: {
            ...whereMikrotik,
            userId: req.userId // 🛡️ CRITICAL: Strict scoping to current company's root vendor ID
          },
        },
      ],
    });

    return res.json({
      success: true,
      data: data,
      independentMembers: independentMembers,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const createOdp = async (req, res) => {
  const transaction = await db.transaction();
  try {
    const {
      name,
      totalPort,
      portUsed = 0,
      latitude,
      longitude,
      mikrotikId,
      type,
      vendorOdpId,
      snmpDeviceId,
    } = req.body;
    const files = req.files || {};
    const { imageOdpFile } = files;

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req?.["userChildId"] ? req.userChildId : req.userId,
      },
    });

    const authorizedMikrotiks = getPermission?.mikrotikAccessList
      ? getPermission.mikrotikAccessList.split(",").map((item) => Number(item))
      : [];

    if (!authorizedMikrotiks.includes(Number(mikrotikId))) {
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki akses ke server Mikrotik ini"
      });
    }

    await VendorOdp.build({
      name,
      totalPort,
      vendorMikrotikId: mikrotikId,
    }).validate();

    let dataCreate = {
      name,
      totalPort: Number(totalPort),
      portUsed: Number(portUsed),
      portAvailable: Number(totalPort) - Number(portUsed),
      latitude,
      longitude,
      type,
      vendorOdpId: vendorOdpId ? Number(vendorOdpId) : null,
      vendorMikrotikId: mikrotikId,
      snmpDeviceId: snmpDeviceId || null,
    };

    if (imageOdpFile) {
      const uploads = await uploadToGallery(
        imageOdpFile.tempFilePath,
        imageOdpFile.name,
      );
      if (uploads.success) {
        dataCreate["imageOdp"] = uploads.url;
      }
    }

    const createdOdp = await VendorOdp.create(dataCreate, { transaction });

    // If it has a parent ODC, update the parent's usage
    if (vendorOdpId) {
      const parentOdc = await VendorOdp.findByPk(Number(vendorOdpId), {
        transaction,
      });
      if (parentOdc) {
        const countChildren = await VendorOdp.count({
          where: { vendorOdpId: parentOdc.id },
          transaction,
        });
        await parentOdc.update(
          {
            portUsed: countChildren,
            portAvailable: parentOdc.totalPort - countChildren,
          },
          { transaction },
        );
      }
    }

    await transaction.commit();
    return res.json({
      success: true,
      message: "ODP/ODC berhasil di tambahkan",
    });
  } catch (error) {
    if (transaction) await transaction.rollback();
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

export const updateOdp = async (req, res) => {
  const transaction = await db.transaction();
  try {
    const odpId = req.params.id;
    const {
      name,
      totalPort = 0,
      vendorId,
      imageOdp,
      latitude,
      longitude,
      mikrotikId,
      type, // 'odp' or 'odc'
      vendorOdpId = null,
      snmpDeviceId = null,
    } = req.body;
    const files = req.files || {};
    const { imageOdpFile } = files;

    const getOdp = await VendorOdp.findByPk(Number(odpId), { transaction });
    if (!getOdp) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: "Data tidak ditemukan",
      });
    }

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req?.["userChildId"] ? req.userChildId : req.userId,
      },
    });

    const authorizedMikrotiks = getPermission?.mikrotikAccessList
      ? getPermission.mikrotikAccessList.split(",").map((item) => Number(item))
      : [];

    if (!authorizedMikrotiks.includes(Number(getOdp.vendorMikrotikId)) || (mikrotikId && !authorizedMikrotiks.includes(Number(mikrotikId)))) {
      await transaction.rollback();
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki akses untuk mengubah data ini"
      });
    }

    await VendorOdp.build({
      name,
      totalPort,
      vendorMikrotikId: mikrotikId,
    }).validate();

    // 1. Calculate actual port used based on type
    let actualPortUsed = 0;
    if (type === "odc") {
      // If ODC, count child ODPs/ODCs
      actualPortUsed = await VendorOdp.count({
        where: { vendorOdpId: odpId },
        transaction,
      });
    } else {
      // If ODP, count member customers
      actualPortUsed = await Member.count({
        where: { vendorOdpId: odpId },
        transaction,
      });
    }

    if (Number(totalPort) < actualPortUsed) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: `Total port tidak boleh kurang dari jumlah yang sudah terpasang (${actualPortUsed})`,
      });
    }

    let dataUdate = {
      name,
      totalPort: Number(totalPort),
      portUsed: actualPortUsed,
      portAvailable: Number(totalPort) - actualPortUsed,
      vendorId,
      imageOdp,
      latitude,
      longitude,
      type,
      vendorOdpId: vendorOdpId ? Number(vendorOdpId) : null,
      vendorMikrotikId: mikrotikId,
      snmpDeviceId: snmpDeviceId || null,
    };

    if (imageOdpFile) {
      if (getOdp.imageOdp) {
        await deleteFromGallery(getOdp.imageOdp);
      }

      const uploads = await uploadToGallery(
        imageOdpFile.tempFilePath,
        imageOdpFile.name,
        imageOdpFile.mimetype,
      );
      if (uploads.success) {
        dataUdate["imageOdp"] = uploads.url;
      }
    }

    const oldParentId = getOdp.vendorOdpId;
    const newParentId = vendorOdpId ? Number(vendorOdpId) : null;

    await VendorOdp.update(dataUdate, {
      where: { id: odpId },
      transaction,
    });

    // 2. Handle Parent ODC recount if parent changed
    if (oldParentId !== newParentId) {
      // Update OLD parent
      if (oldParentId) {
        const oldParent = await VendorOdp.findByPk(oldParentId, {
          transaction,
        });
        if (oldParent) {
          const countOld = await VendorOdp.count({
            where: { vendorOdpId: oldParentId },
            transaction,
          });
          await oldParent.update(
            {
              portUsed: countOld,
              portAvailable: oldParent.totalPort - countOld,
            },
            { transaction },
          );
        }
      }
      // Update NEW parent
      if (newParentId) {
        const newParent = await VendorOdp.findByPk(newParentId, {
          transaction,
        });
        if (newParent) {
          const countNew = await VendorOdp.count({
            where: { vendorOdpId: newParentId },
            transaction,
          });
          await newParent.update(
            {
              portUsed: countNew,
              portAvailable: newParent.totalPort - countNew,
            },
            { transaction },
          );
        }
      }
    }

    await transaction.commit();
    return res.json({
      success: true,
      message: "Data berhasil di ubah",
    });
  } catch (error) {
    if (transaction) await transaction.rollback();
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

export const deleteOdp = async (req, res) => {
  const transaction = await db.transaction();
  try {
    const odpId = req.params.id;

    const getOdp = await VendorOdp.findByPk(odpId, { transaction });
    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req?.["userChildId"] ? req.userChildId : req.userId,
      },
    });

    const authorizedMikrotiks = getPermission?.mikrotikAccessList
      ? getPermission.mikrotikAccessList.split(",").map((item) => Number(item))
      : [];

    if (!getOdp || !authorizedMikrotiks.includes(Number(getOdp.vendorMikrotikId))) {
      await transaction.rollback();
      return res.status(403).json({
        success: false,
        message: "Data tidak ditemukan atau Anda tidak memiliki akses",
      });
    }

    const parentId = getOdp.vendorOdpId;

    await VendorOdp.destroy({
      where: { id: odpId },
      transaction,
    });

    if (parentId) {
      const parentOdc = await VendorOdp.findByPk(parentId, { transaction });
      if (parentOdc) {
        const countChildren = await VendorOdp.count({
          where: { vendorOdpId: parentId },
          transaction,
        });
        await parentOdc.update(
          {
            portUsed: countChildren,
            portAvailable: parentOdc.totalPort - countChildren,
          },
          { transaction },
        );
      }
    }

    await transaction.commit();
    return res.json({
      success: true,
      message: "Data berhasil di hapus",
    });
  } catch (error) {
    if (transaction) await transaction.rollback();
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      error: error.toString(),
    });
  }
};

export const updateLocation = async (req, res) => {
  try {
    const { id } = req.params;
    const { latitude, longitude, vendorOdpId } = req.body;

    if (!req.body.hasOwnProperty('latitude') || !req.body.hasOwnProperty('longitude')) {
      return res.status(400).json({
        success: false,
        message: "Payload tidak lengkap (latitude/longitude wajib disertakan)",
      });
    }

    const getOdp = await VendorOdp.findByPk(id);
    const getPermission = await UserPermissions.findOne({
      where: {
        userId: req?.["userChildId"] ? req.userChildId : req.userId,
      },
    });

    const authorizedMikrotiks = getPermission?.mikrotikAccessList
      ? getPermission.mikrotikAccessList.split(",").map((item) => Number(item))
      : [];

    if (!getOdp || !authorizedMikrotiks.includes(Number(getOdp.vendorMikrotikId))) {
      return res.status(403).json({
        success: false,
        message: "Data tidak ditemukan atau Anda tidak memiliki akses",
      });
    }

    const updateData = { latitude, longitude };
    if (req.body.hasOwnProperty('vendorOdpId')) {
      updateData.vendorOdpId = vendorOdpId ? Number(vendorOdpId) : null;
    }

    const [affectedRows] = await VendorOdp.update(
      updateData,
      { where: { id } }
    );

    console.log(`[UpdateLocation] Result: ${affectedRows} row(s) updated`);

    if (affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Data ODP/ODC tidak ditemukan atau tidak ada perubahan",
      });
    }

    return res.json({
      success: true,
      message: "Lokasi ODP/ODC berhasil diperbarui",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
