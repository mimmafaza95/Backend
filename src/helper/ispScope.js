import { Op } from "sequelize";
import Vendor from "../models/Vendor.js";
import CompanyInformation from "../models/CompanyInformation.js";
import Users from "../models/Users.js";
import UserPermissions from "../models/UserPermissions.js";

export const isIspOwner = (req) => req.role === "isp";

// Cek slug permission untuk request berjalan:
// role "isp" = akses penuh; selain itu baca snapshot user_permissions milik
// sub-akun (userChildId) atau akun sendiri (mitra).
export const hasPermission = async (req, slug) => {
  if (req.role === "isp") return true;
  const permId = req["userChildId"] || req.userId;
  if (!permId || !slug) return false;
  const perm = await UserPermissions.findOne({
    where: { userId: permId },
    attributes: ["name"],
  });
  if (!perm?.name) return false;
  return perm.name.split(",").map((s) => s.trim()).includes(slug);
};

// True jika akses setingkat pemilik ISP: akun ISP itu sendiri ATAU sub-akun (staff)
// yang pemiliknya akun ISP. Sub-akun mitra tetap false.
export const isIspAccess = async (req) => {
  if (req.role === "isp") return true;
  if (req.userChildId && req.userId) {
    const owner = await Users.findByPk(req.userId, { attributes: ["role"], raw: true });
    return owner?.role === "isp";
  }
  return false;
};

// Setiap akun (ISP maupun mitra) hanya mengakses data miliknya sendiri.
export const resolveOwnerIds = async (req) => [req.userId];

export const resolveVendorIds = async (req) => {
  const vendors = await Vendor.findAll({
    where: { userId: req.userId },
    attributes: ["id"],
    raw: true,
  });
  return vendors.map((v) => v.id);
};

// Vendor milik akun sendiri + vendor milik mitra di bawah ISP (khusus owner ISP).
export const resolveAccessibleVendorIds = async (req) => {
  const ownerIds = [req.userId];
  if (isIspOwner(req)) {
    const mitras = await CompanyInformation.findAll({
      where: { ispId: req.userId },
      attributes: ["userId"],
      raw: true,
    });
    mitras.forEach((m) => {
      if (m.userId) ownerIds.push(m.userId);
    });
  }
  const vendors = await Vendor.findAll({
    where: { userId: { [Op.in]: ownerIds } },
    attributes: ["id"],
    raw: true,
  });
  return vendors.map((v) => v.id);
};
