import express from "express";
import { Op } from "sequelize";
import * as Journals from "../../controller/vendor/journalController.js";
import * as Reports from "../../controller/vendor/reportController.js";
import { isIspOwner, resolveAccessibleVendorIds, resolveOwnerIds } from "../../helper/ispScope.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Vendor from "../../models/Vendor.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";

const router = express.Router();

// Daftar server untuk filter laporan: server milik akun sendiri + server
// milik mitra (owner ISP), agar bisa memilih server milik mitra terpilih.
// vendorId-nya dipakai sebagai filter vendorId di journal_voucher.
router.get("/report/servers", async (req, res) => {
  try {
    const ownerIds = await resolveOwnerIds(req);
    if (isIspOwner(req)) {
      const mitras = await CompanyInformation.findAll({
        where: { ispId: req.userId },
        attributes: ["userId"],
        raw: true,
      });
      mitras.forEach((m) => {
        if (m.userId && !ownerIds.includes(m.userId)) ownerIds.push(m.userId);
      });
    }
    const mikrotikData = await VendorMikrotik.findAll({
      where: { userId: { [Op.in]: ownerIds } },
      attributes: ["id", "name", "isActive"],
      raw: true,
    });

    const vendorRows = await Vendor.findAll({
      where: { userId: { [Op.in]: ownerIds } },
      attributes: ["id", "name", "vendorMikrotikId"],
      raw: true,
    });
    const vendorByMikrotik = {};
    vendorRows.forEach((v) => {
      if (v.vendorMikrotikId) vendorByMikrotik[v.vendorMikrotikId] = v;
    });

    const data = mikrotikData.map((item) => {
      const vendor = vendorByMikrotik[item.id] || {};
      return {
        id: item.id,
        name: item.name,
        vendorId: vendor.id ?? null,
        vendorName: vendor.name ?? "",
        isActive: item.isActive,
      };
    });

    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
});

// Daftar mitra beserta vendorId-nya untuk filter laporan keuangan
// (daftar sama dengan halaman Mitra). Hanya owner ISP; selain itu kosong
// (filter disembunyikan di frontend).
router.get("/report/mitras", async (req, res) => {
  try {
    if (!isIspOwner(req)) return res.json({ success: true, data: [] });

    const accessible = await resolveAccessibleVendorIds(req);
    const inScope = (ids) => ids.filter((id) => accessible.includes(id));

    const mitras = await CompanyInformation.findAll({
      where: { ispId: req.userId },
      attributes: ["id", "name", "userId"],
      order: [["name", "ASC"]],
      raw: true,
    });
    const data = [];
    for (const m of mitras) {
      const where = { [Op.or]: [{ companyInformationId: m.id }] };
      if (m.userId) where[Op.or].push({ userId: m.userId });
      const vs = await Vendor.findAll({ where, attributes: ["id"], raw: true });
      data.push({ id: m.id, name: m.name, vendorIds: inScope(vs.map((v) => v.id)) });
    }

    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
});

// Iriskan vendorId di body dengan vendor yang boleh diakses akun ini
// (akun sendiri + mitra untuk owner ISP). Kosong = semua vendor aksesibel.
const scopeReportVendor = async (req, res, next) => {
  try {
    const accessible = await resolveAccessibleVendorIds(req);
    const requested = Array.isArray(req.body?.vendorId)
      ? req.body.vendorId.map(Number).filter((n) => Number.isFinite(n))
      : [];
    const scoped = requested.length
      ? requested.filter((id) => accessible.includes(id))
      : accessible;
    req.body = { ...(req.body || {}), vendorId: scoped };
    return next();
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

// Journal
router.get("/journal/list", Journals.getJournal);
router.post("/journal/create", Journals.createJournal);
router.put("/journal/update/:id", Journals.updateJournal);
router.delete("/journal/delete/:id", Journals.deleteJournal);

// Laporan keuangan
router.post("/report/profit_loss", scopeReportVendor, Reports.getProfitLoss);
router.post("/report/cash_flow", scopeReportVendor, Reports.getCashFlow);
router.post(
  "/report/cash_bank_mutation",
  scopeReportVendor,
  Reports.getCashBankMutation,
);
router.post("/report/balance_sheet", scopeReportVendor, Reports.getBalanceSheet);

export default router;
