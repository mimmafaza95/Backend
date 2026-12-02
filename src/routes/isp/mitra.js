import express from "express";
import { RoleIsp } from "../../middleware/RoleIsp.js";
import {
  getMitraList,
  getMitraDetail,
  getMitraStats,
  getMitraCustomers,
  getMitraPayments,
  changeMitraSuspend,
  changeMitraIsolir,
  changeMitraDisable,
  uploadExcelMitra,
  downloadExcelTemplateMitra,
  createMitra,
  bulkCreateMitra,
  updateMitra,
  deleteMitra,
  getIspOdpList,
  getOwnCustomers,
  getOwnCustomerDetail,
  impersonateMitra,
} from "../../controller/isp/mitraController.js";

const router = express.Router();

router.get("/mitra/list", RoleIsp, getMitraList);
router.post("/mitra/create", RoleIsp, createMitra);
router.post("/mitra/bulk_create", RoleIsp, bulkCreateMitra);
router.get("/mitra/detail/:id", RoleIsp, getMitraDetail);
router.get("/mitra/impersonate/:id", RoleIsp, impersonateMitra);
router.put("/mitra/update/:id", RoleIsp, updateMitra);
router.delete("/mitra/delete/:id", RoleIsp, deleteMitra);
router.get("/mitra/stats/:id", RoleIsp, getMitraStats);
router.get("/mitra/customer/:id", RoleIsp, getMitraCustomers);
router.get("/mitra/payments/:id", RoleIsp, getMitraPayments);
router.post("/mitra/upload_excel", RoleIsp, uploadExcelMitra);
router.get("/mitra/download_excel_template", RoleIsp, downloadExcelTemplateMitra);
router.put("/mitra/change_suspend/:id", RoleIsp, changeMitraSuspend);
router.put("/mitra/change_isolir/:id", RoleIsp, changeMitraIsolir);
router.put("/mitra/change_disable/:id", RoleIsp, changeMitraDisable);

router.get("/odp/list", getIspOdpList);
router.get("/customer/list", getOwnCustomers);
router.get("/customer/detail/:id", getOwnCustomerDetail);

export default router;
