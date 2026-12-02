import LandingTeamMember from "../../models/LandingTeamMember.js";
import LandingContent from "../../models/LandingContent.js";
import LandingGallery from "../../models/LandingGallery.js";
import { uploadToGallery, deleteFromGallery } from "../../helper/GalleryHelper.js";

const MAX_PHOTO_SIZE = 2 * 1024 * 1024;

// Section konten landing yang boleh disimpan (kunci unik per user)
const LANDING_SECTIONS = [
  "hero", "trust", "package", "advantages", "audience",
  "coverage", "speed", "testimonial", "gallery", "faq", "cta",
];

async function findOwned(id, userId) {
  const row = await LandingTeamMember.findByPk(id);
  if (!row || Number(row.userId) !== Number(userId)) return null;
  return row;
}

async function savePhoto(file) {
  if (!file) return { success: true, url: null };
  if (file.mimetype && !String(file.mimetype).startsWith("image/")) {
    return { success: false, message: "File harus berupa gambar" };
  }
  if (file.size > MAX_PHOTO_SIZE) {
    return { success: false, message: "Ukuran foto maksimal 2MB" };
  }
  return uploadToGallery(file.tempFilePath, file.name, file.mimetype);
}

function parseBool(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "boolean") return value;
  const s = String(value).toLowerCase();
  if (["1", "true", "on", "yes"].includes(s)) return true;
  if (["0", "false", "off", "no"].includes(s)) return false;
  return null;
}

// Normalisasi nomor WA → format internasional tanpa "+" (untuk link wa.me)
function normalizeWa(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  let digits = raw.replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  if (digits.startsWith("8")) digits = "62" + digits;
  return digits || null;
}

export const listTeamMembers = async (req, res) => {
  try {
    const rows = await LandingTeamMember.findAll({
      where: { userId: req.userId },
      order: [
        ["sortOrder", "ASC"],
        ["id", "ASC"],
      ],
    });
    return res.json({ success: true, data: rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const createTeamMember = async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name) {
      return res.status(400).json({ success: false, message: "Nama wajib diisi" });
    }
    const position = String(req.body.position || "").trim() || null;
    const socialLink = String(req.body.socialLink || "").trim() || null;
    const whatsapp = normalizeWa(req.body.whatsapp);
    const sortOrder = Number(req.body.sortOrder) || 0;
    const isActive = parseBool(req.body.isActive);
    const isLanding = parseBool(req.body.isLanding);

    let photo = null;
    const file = req.files && req.files.photo;
    if (file) {
      const up = await savePhoto(file);
      if (!up.success) {
        return res.status(400).json({ success: false, message: up.message });
      }
      photo = up.url;
    }

    const row = await LandingTeamMember.create({
      userId: req.userId,
      name,
      position,
      photo,
      socialLink,
      whatsapp,
      sortOrder,
      isActive: isActive === null ? true : isActive,
      isLanding: isLanding === null ? false : isLanding,
    });
    return res.json({ success: true, message: "Anggota tim berhasil ditambahkan", data: row });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const updateTeamMember = async (req, res) => {
  try {
    const row = await findOwned(req.params.id, req.userId);
    if (!row) {
      return res.status(404).json({ success: false, message: "Anggota tim tidak ditemukan" });
    }

    const name = req.body.name !== undefined ? String(req.body.name || "").trim() : row.name;
    if (!name) {
      return res.status(400).json({ success: false, message: "Nama wajib diisi" });
    }

    const update = {
      name,
      position: req.body.position !== undefined ? String(req.body.position || "").trim() || null : row.position,
      socialLink: req.body.socialLink !== undefined ? String(req.body.socialLink || "").trim() || null : row.socialLink,
      whatsapp: req.body.whatsapp !== undefined ? normalizeWa(req.body.whatsapp) : row.whatsapp,
      sortOrder: req.body.sortOrder !== undefined ? Number(req.body.sortOrder) || 0 : row.sortOrder,
    };

    const isActive = parseBool(req.body.isActive);
    if (isActive !== null) update.isActive = isActive;
    const isLanding = parseBool(req.body.isLanding);
    if (isLanding !== null) update.isLanding = isLanding;

    const file = req.files && req.files.photo;
    const removePhoto = String(req.body.removePhoto || "") === "1";
    if (file) {
      const up = await savePhoto(file);
      if (!up.success) {
        return res.status(400).json({ success: false, message: up.message });
      }
      if (row.photo) await deleteFromGallery(row.photo);
      update.photo = up.url;
    } else if (removePhoto) {
      if (row.photo) await deleteFromGallery(row.photo);
      update.photo = null;
    }

    await row.update(update);
    return res.json({ success: true, message: "Anggota tim berhasil diubah", data: row });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const reorderTeamMembers = async (req, res) => {
  try {
    const ids = Array.isArray(req.body.orderIds) ? req.body.orderIds.map(Number) : [];
    if (!ids.length) {
      return res.status(400).json({ success: false, message: "Daftar id urutan tidak boleh kosong" });
    }

    const rows = await LandingTeamMember.findAll({ where: { userId: req.userId } });
    const ownedIds = new Set(rows.map((r) => Number(r.id)));
    if (ids.some((id) => !ownedIds.has(id))) {
      return res.status(400).json({ success: false, message: "Data tidak valid" });
    }

    for (let i = 0; i < ids.length; i++) {
      await LandingTeamMember.update({ sortOrder: i + 1 }, { where: { id: ids[i], userId: req.userId } });
    }
    return res.json({ success: true, message: "Urutan berhasil disimpan" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const deleteTeamMember = async (req, res) => {
  try {
    const row = await findOwned(req.params.id, req.userId);
    if (!row) {
      return res.status(404).json({ success: false, message: "Anggota tim tidak ditemukan" });
    }
    if (row.photo) await deleteFromGallery(row.photo);
    await row.destroy();
    return res.json({ success: true, message: "Anggota tim berhasil dihapus" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const getPublicTeamMembers = async (req, res) => {
  try {
    // ?landing=1 → hanya anggota yang dicentang "Tampilkan di Landing" (section Tim)
    // tanpa param → semua anggota aktif (halaman /tim)
    const landingOnly = ["1", "true"].includes(String(req.query.landing || "").toLowerCase());
    const where = landingOnly
      ? { isActive: true, isLanding: true }
      : { isActive: true };
    const rows = await LandingTeamMember.findAll({
      where,
      attributes: ["id", "name", "position", "photo", "socialLink", "whatsapp", "sortOrder"],
      order: [
        ["sortOrder", "ASC"],
        ["id", "ASC"],
      ],
    });
    return res.json({ success: true, data: rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

/* ============ Konten teks landing (judul, FAQ, dll) ============ */

// GET /public/landing/content — publik, gabung semua section jadi satu objek
export const getPublicLandingContent = async (req, res) => {
  try {
    const rows = await LandingContent.findAll({
      attributes: ["section", "content"],
    });
    const data = {};
    for (const row of rows) {
      try {
        data[row.section] = JSON.parse(row.content);
      } catch {
        /* abaikan konten rusak */
      }
    }
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

// GET /isp/landing/content/list — khusus ISP, semua section miliknya
export const listLandingContent = async (req, res) => {
  try {
    const rows = await LandingContent.findAll({
      where: { userId: req.userId },
      attributes: ["section", "content", "updatedAt"],
    });
    const data = {};
    for (const row of rows) {
      try {
        data[row.section] = JSON.parse(row.content);
      } catch {
        /* abaikan */
      }
    }
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

// POST /isp/landing/content/save — upsert satu section { section, content }
export const saveLandingContent = async (req, res) => {
  try {
    const section = String(req.body.section || "").trim();
    if (!LANDING_SECTIONS.includes(section)) {
      return res.status(400).json({ success: false, message: "Section tidak dikenal" });
    }
    const content = req.body.content;
    if (content === undefined || content === null || typeof content !== "object" || Array.isArray(content)) {
      return res.status(400).json({ success: false, message: "Konten tidak valid" });
    }

    const json = JSON.stringify(content);
    const existing = await LandingContent.findOne({ where: { userId: req.userId, section } });
    if (existing) {
      await existing.update({ content: json });
    } else {
      await LandingContent.create({ userId: req.userId, section, content: json });
    }
    return res.json({ success: true, message: "Konten berhasil disimpan" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

/* ============ Galeri landing (gambar + deskripsi singkat) ============ */

async function findOwnedGallery(id, userId) {
  const row = await LandingGallery.findByPk(id);
  if (!row || Number(row.userId) !== Number(userId)) return null;
  return row;
}

export const listGallery = async (req, res) => {
  try {
    const rows = await LandingGallery.findAll({
      where: { userId: req.userId },
      order: [
        ["sortOrder", "ASC"],
        ["id", "ASC"],
      ],
    });
    return res.json({ success: true, data: rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const createGallery = async (req, res) => {
  try {
    const file = req.files && req.files.imageFile;
    if (!file) {
      return res.status(400).json({ success: false, message: "Gambar wajib diunggah" });
    }
    const up = await savePhoto(file);
    if (!up.success) {
      return res.status(400).json({ success: false, message: up.message });
    }

    const caption = String(req.body.caption || "").trim() || null;
    const sortOrder = Number(req.body.sortOrder) || 0;
    const isActive = parseBool(req.body.isActive);
    const isLanding = parseBool(req.body.isLanding);

    const row = await LandingGallery.create({
      userId: req.userId,
      imagePath: up.url,
      caption,
      sortOrder,
      isActive: isActive === null ? true : isActive,
      isLanding: isLanding === null ? true : isLanding,
    });
    return res.json({ success: true, message: "Gambar berhasil ditambahkan", data: row });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const updateGallery = async (req, res) => {
  try {
    const row = await findOwnedGallery(req.params.id, req.userId);
    if (!row) {
      return res.status(404).json({ success: false, message: "Gambar tidak ditemukan" });
    }

    const update = {
      caption: req.body.caption !== undefined ? String(req.body.caption || "").trim() || null : row.caption,
      sortOrder: req.body.sortOrder !== undefined ? Number(req.body.sortOrder) || 0 : row.sortOrder,
    };

    const isActive = parseBool(req.body.isActive);
    if (isActive !== null) update.isActive = isActive;
    const isLanding = parseBool(req.body.isLanding);
    if (isLanding !== null) update.isLanding = isLanding;

    const file = req.files && req.files.imageFile;
    if (file) {
      const up = await savePhoto(file);
      if (!up.success) {
        return res.status(400).json({ success: false, message: up.message });
      }
      if (row.imagePath) await deleteFromGallery(row.imagePath);
      update.imagePath = up.url;
    }

    await row.update(update);
    return res.json({ success: true, message: "Gambar berhasil diubah", data: row });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const reorderGallery = async (req, res) => {
  try {
    const ids = Array.isArray(req.body.orderIds) ? req.body.orderIds.map(Number) : [];
    if (!ids.length) {
      return res.status(400).json({ success: false, message: "Daftar id urutan tidak boleh kosong" });
    }

    const rows = await LandingGallery.findAll({ where: { userId: req.userId } });
    const ownedIds = new Set(rows.map((r) => Number(r.id)));
    if (ids.some((id) => !ownedIds.has(id))) {
      return res.status(400).json({ success: false, message: "Data tidak valid" });
    }

    for (let i = 0; i < ids.length; i++) {
      await LandingGallery.update({ sortOrder: i + 1 }, { where: { id: ids[i], userId: req.userId } });
    }
    return res.json({ success: true, message: "Urutan berhasil disimpan" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const deleteGallery = async (req, res) => {
  try {
    const row = await findOwnedGallery(req.params.id, req.userId);
    if (!row) {
      return res.status(404).json({ success: false, message: "Gambar tidak ditemukan" });
    }
    if (row.imagePath) await deleteFromGallery(row.imagePath);
    await row.destroy();
    return res.json({ success: true, message: "Gambar berhasil dihapus" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const getPublicGallery = async (req, res) => {
  try {
    const rows = await LandingGallery.findAll({
      where: { isActive: true, isLanding: true },
      attributes: ["id", "imagePath", "caption", "sortOrder"],
      order: [
        ["sortOrder", "ASC"],
        ["id", "ASC"],
      ],
    });
    return res.json({ success: true, data: rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
