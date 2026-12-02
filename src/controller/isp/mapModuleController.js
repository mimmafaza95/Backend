import { Op } from "sequelize";
import MapModule from "../../models/MapModule.js";
import MapModuleItem from "../../models/MapModuleItem.js";
import VendorOdp from "../../models/vendorOdp.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import Member from "../../models/Member.js";
import Vendor from "../../models/Vendor.js";
import { uploadToGallery, deleteFromGallery } from "../../helper/GalleryHelper.js";

// Module bawaan — mirror `mapModules` di frontend/src/assets/data/sidebarIsp.json
const DEFAULT_MODULES = [
  { name: "ODC", type: "odc", icon: "box", color: "#4F46E5" },
  { name: "ODP", type: "odp", icon: "git-branch", color: "#769cfb" },
  { name: "Pelanggan", type: "customer", icon: "user", color: "#10B981" },
  { name: "Server", type: "server", icon: "server", color: "#F59E0B" },
];

function slugify(name) {
  return String(name).trim().toLowerCase().replace(/\s+/g, "_");
}

async function ensureDefaults(userId) {
  for (const def of DEFAULT_MODULES) {
    const exists = await MapModule.findOne({
      where: { userId, type: def.type },
    });
    if (!exists) {
      await MapModule.create({ userId, ...def, isDefault: true, enabled: true });
    }
  }
}

async function findOwned(id, userId) {
  const row = await MapModule.findByPk(id);
  if (!row || Number(row.userId) !== Number(userId)) return null;
  return row;
}

export const getList = async (req, res) => {
  try {
    await ensureDefaults(req.userId);
    const rows = await MapModule.findAll({
      where: { userId: req.userId },
      order: [
        ["isDefault", "DESC"],
        ["createdAt", "ASC"],
      ],
    });
    return res.json({ success: true, data: rows });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const createModule = async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const icon = req.body.icon || "map-pin";
    const color = req.body.color || "#a855f7";

    if (!name) {
      return res.status(400).json({ success: false, message: "Nama module wajib diisi" });
    }

    const type = "custom_" + slugify(name);
    const duplicate = await MapModule.findOne({
      where: { userId: req.userId, [Op.or]: [{ name }, { type }] },
    });
    if (duplicate) {
      return res.status(400).json({ success: false, message: "Module sudah ada" });
    }

    const row = await MapModule.create({
      userId: req.userId,
      name,
      type,
      icon,
      color,
      isDefault: false,
      enabled: true,
    });
    return res.json({ success: true, message: "Module berhasil ditambahkan", data: row });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const updateModule = async (req, res) => {
  try {
    const row = await findOwned(req.params.id, req.userId);
    if (!row) {
      return res.status(404).json({ success: false, message: "Module tidak ditemukan" });
    }
    if (row.isDefault) {
      return res.status(400).json({ success: false, message: "Module bawaan tidak bisa diubah" });
    }

    const name = String(req.body.name || row.name).trim();
    const icon = req.body.icon || row.icon;
    const color = req.body.color || row.color;
    if (!name) {
      return res.status(400).json({ success: false, message: "Nama module wajib diisi" });
    }

    const duplicate = await MapModule.findOne({
      where: { userId: req.userId, name, id: { [Op.ne]: row.id } },
    });
    if (duplicate) {
      return res.status(400).json({ success: false, message: "Module sudah ada" });
    }

    // type tetap (dibuat saat pertama kali) supaya data/ query ?module= tidak rusak
    await row.update({ name, icon, color });
    return res.json({ success: true, message: "Module berhasil diubah", data: row });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const deleteModule = async (req, res) => {
  try {
    const row = await findOwned(req.params.id, req.userId);
    if (!row) {
      return res.status(404).json({ success: false, message: "Module tidak ditemukan" });
    }
    if (row.isDefault) {
      return res.status(400).json({ success: false, message: "Module bawaan tidak bisa dihapus" });
    }

    // Hapus juga data (item) di dalam module beserta fotonya
    const items = await MapModuleItem.findAll({ where: { mapModuleId: row.id } });
    for (const item of items) {
      if (item.imagePath) await deleteFromGallery(item.imagePath);
      await item.destroy();
    }

    await row.destroy();
    return res.json({ success: true, message: "Module berhasil dihapus" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const toggleModule = async (req, res) => {
  try {
    const row = await findOwned(req.params.id, req.userId);
    if (!row) {
      return res.status(404).json({ success: false, message: "Module tidak ditemukan" });
    }
    await row.update({ enabled: !row.enabled });
    return res.json({ success: true, message: "Status module diperbarui", data: row });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

/* ============ Data (item) di dalam module ============ */

// Validasi relasi ke semua jenis module: odc/odp (vendor_odp), customer (member),
// server (vendor_mikrotik), custom_<type> (map_module_items). Semua di-scope ke owner.
async function validateRelation(userId, relatedType, relatedId) {
  if (!relatedType && !relatedId) return { ok: true, relatedType: null, relatedId: null };
  if (!relatedType || !relatedId) return { ok: false, message: "Relasi tidak lengkap" };

  const id = Number(relatedId);

  if (relatedType === "odc" || relatedType === "odp") {
    const row = await VendorOdp.findByPk(id);
    if (!row || row.type !== relatedType) return { ok: false, message: "Relasi ODP/ODC tidak ditemukan" };
    const mik = row.vendorMikrotikId ? await VendorMikrotik.findByPk(row.vendorMikrotikId) : null;
    if (!mik || Number(mik.userId) !== Number(userId)) return { ok: false, message: "Relasi ODP/ODC tidak ditemukan" };
  } else if (relatedType === "customer") {
    const row = await Member.findByPk(id);
    const vendor = row?.vendorId ? await Vendor.findByPk(row.vendorId) : null;
    if (!row || !vendor || Number(vendor.userId) !== Number(userId)) return { ok: false, message: "Relasi pelanggan tidak ditemukan" };
  } else if (relatedType === "server") {
    const row = await VendorMikrotik.findByPk(id);
    if (!row || Number(row.userId) !== Number(userId)) return { ok: false, message: "Relasi server tidak ditemukan" };
  } else if (String(relatedType).startsWith("custom_")) {
    const item = await MapModuleItem.findByPk(id);
    const mod = item ? await MapModule.findByPk(item.mapModuleId) : null;
    if (!item || Number(item.userId) !== Number(userId) || !mod || mod.type !== relatedType) {
      return { ok: false, message: "Relasi data module tidak ditemukan" };
    }
  } else {
    return { ok: false, message: "Jenis relasi tidak dikenal" };
  }

  return { ok: true, relatedType, relatedId: id };
}

async function saveItemPhoto(file) {
  if (!file) return { success: true, url: null };
  if (file.mimetype && !String(file.mimetype).startsWith("image/")) {
    return { success: false, message: "File harus berupa gambar" };
  }
  return uploadToGallery(file.tempFilePath, file.name, file.mimetype);
}

async function itemsWithModule(userId) {
  const modules = await MapModule.findAll({ where: { userId } });
  const modMap = new Map(modules.map((m) => [m.id, m]));
  const items = await MapModuleItem.findAll({
    where: { userId },
    order: [
      ["mapModuleId", "ASC"],
      ["createdAt", "ASC"],
    ],
  });
  return items.map((i) => {
    const mod = modMap.get(i.mapModuleId);
    return {
      ...i.toJSON(),
      moduleType: mod ? mod.type : null,
      moduleName: mod ? mod.name : null,
    };
  });
}

export const getItemList = async (req, res) => {
  try {
    const data = await itemsWithModule(req.userId);
    return res.json({ success: true, data });
  } catch (error) {
    return res.json({ success: false, message: error.toString() });
  }
};

export const createItem = async (req, res) => {
  try {
    const { mapModuleId, name, description, relatedType, relatedId, latitude, longitude } = req.body;
    const trimmedName = String(name || "").trim();
    if (!trimmedName) {
      return res.status(400).json({ success: false, message: "Nama data wajib diisi" });
    }

    const mod = await findOwned(mapModuleId, req.userId);
    if (!mod) {
      return res.status(404).json({ success: false, message: "Module tidak ditemukan" });
    }
    if (mod.isDefault) {
      return res.status(400).json({ success: false, message: "Data hanya bisa ditambahkan ke module custom" });
    }

    const rel = await validateRelation(req.userId, relatedType, relatedId);
    if (!rel.ok) {
      return res.status(400).json({ success: false, message: rel.message });
    }

    let imagePath = null;
    const file = req.files && req.files.imageFile;
    if (file) {
      const up = await saveItemPhoto(file);
      if (!up.success) {
        return res.status(400).json({ success: false, message: up.message });
      }
      imagePath = up.url;
    }

    const row = await MapModuleItem.create({
      userId: req.userId,
      mapModuleId: mod.id,
      name: trimmedName,
      description: description || null,
      imagePath,
      latitude: latitude === undefined || latitude === null || latitude === "" ? null : String(latitude),
      longitude: longitude === undefined || longitude === null || longitude === "" ? null : String(longitude),
      relatedType: rel.relatedType,
      relatedId: rel.relatedId,
    });

    return res.json({
      success: true,
      message: "Data berhasil ditambahkan",
      data: { ...row.toJSON(), moduleType: mod.type, moduleName: mod.name },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

async function findOwnedItem(id, userId) {
  const row = await MapModuleItem.findByPk(id);
  if (!row || Number(row.userId) !== Number(userId)) return null;
  return row;
}

export const updateItem = async (req, res) => {
  try {
    const row = await findOwnedItem(req.params.id, req.userId);
    if (!row) {
      return res.status(404).json({ success: false, message: "Data tidak ditemukan" });
    }

    const mod = await MapModule.findByPk(row.mapModuleId);
    const name = String(req.body.name ?? row.name).trim();
    if (!name) {
      return res.status(400).json({ success: false, message: "Nama data wajib diisi" });
    }

    const rel = await validateRelation(
      req.userId,
      req.body.relatedType !== undefined ? req.body.relatedType : row.relatedType,
      req.body.relatedId !== undefined ? req.body.relatedId : row.relatedId,
    );
    if (!rel.ok) {
      return res.status(400).json({ success: false, message: rel.message });
    }

    const update = {
      name,
      description: req.body.description !== undefined ? req.body.description || null : row.description,
      relatedType: rel.relatedType,
      relatedId: rel.relatedId,
      latitude: req.body.latitude !== undefined
        ? (req.body.latitude === null || req.body.latitude === "" ? null : String(req.body.latitude))
        : row.latitude,
      longitude: req.body.longitude !== undefined
        ? (req.body.longitude === null || req.body.longitude === "" ? null : String(req.body.longitude))
        : row.longitude,
    };

    const file = req.files && req.files.imageFile;
    const removeImage = String(req.body.removeImage || "") === "1";
    if (file) {
      const up = await saveItemPhoto(file);
      if (!up.success) {
        return res.status(400).json({ success: false, message: up.message });
      }
      if (row.imagePath) await deleteFromGallery(row.imagePath);
      update.imagePath = up.url;
    } else if (removeImage) {
      if (row.imagePath) await deleteFromGallery(row.imagePath);
      update.imagePath = null;
    }

    await row.update(update);
    return res.json({
      success: true,
      message: "Data berhasil diubah",
      data: { ...row.toJSON(), moduleType: mod ? mod.type : null, moduleName: mod ? mod.name : null },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const deleteItem = async (req, res) => {
  try {
    const row = await findOwnedItem(req.params.id, req.userId);
    if (!row) {
      return res.status(404).json({ success: false, message: "Data tidak ditemukan" });
    }
    if (row.imagePath) await deleteFromGallery(row.imagePath);
    await row.destroy();
    return res.json({ success: true, message: "Data berhasil dihapus" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
