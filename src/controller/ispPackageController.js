import IspPackage from "../models/IspPackage.js";
import Sentry from "@sentry/node";

export const getIspPackages = async (req, res) => {
  try {
    const packages = await IspPackage.findAll({ order: [["price", "ASC"]] });
    return res.json({ success: true, data: packages });
  } catch (error) {
    Sentry.captureException(error);
    return res.json({ success: false, message: error.toString() });
  }
};

export const createIspPackage = async (req, res) => {
  try {
    const pkg = await IspPackage.create(req.body);
    return res.status(201).json({ success: true, message: "Paket berhasil ditambahkan", data: pkg });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const updateIspPackage = async (req, res) => {
  try {
    const { id } = req.params;
    const pkg = await IspPackage.findByPk(id);
    if (!pkg) return res.status(404).json({ success: false, message: "Paket tidak ditemukan" });
    await pkg.update(req.body);
    return res.json({ success: true, message: "Paket berhasil diupdate", data: pkg });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};

export const deleteIspPackage = async (req, res) => {
  try {
    const { id } = req.params;
    const pkg = await IspPackage.findByPk(id);
    if (!pkg) return res.status(404).json({ success: false, message: "Paket tidak ditemukan" });
    await pkg.destroy();
    return res.json({ success: true, message: "Paket berhasil dihapus" });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
};
