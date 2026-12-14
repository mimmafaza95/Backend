import express from "express";
import {
  createMemberDirect,
  updateMemberDirect,
  deleteMemberDirect,
  changeSuspendDirect,
  changeDisableDirect,
  bulkDeleteDirect,
  bulkSuspendDirect,
  bulkDisableDirect,
  bulkCreateMemberIsp,
  remoteRouterIsp,
  updateRemoteIsp,
} from "../../controller/isp/memberController.js";
import {
  uploadExcelMember,
  listMember,
  assignMemberToOdp,
  updateMemberSimple,
  updateLocation,
  getSessionHistory,
} from "../../controller/vendor/memberController.js";
import { downloadExcelTemplate } from "../../controller/vendor/excelTemplateController.js";
import * as VendorMessageTemplate from "../../controller/vendor/messageTemplateController.js";

const router = express.Router();

router.post("/member/create", createMemberDirect);
router.post("/member/bulk_create", bulkCreateMemberIsp);
router.post("/member/upload_excel", uploadExcelMember);
router.get("/member/download_excel_template", downloadExcelTemplate);
router.put("/member/update/:id", updateMemberDirect);
router.put("/member/change_suspend/:id", changeSuspendDirect);
router.put("/member/change_disable/:id", changeDisableDirect);
router.post("/member/bulk_suspend", bulkSuspendDirect);
router.post("/member/bulk_disable", bulkDisableDirect);
router.post("/member/bulk_delete", bulkDeleteDirect);
router.delete("/member/delete/:id", deleteMemberDirect);
router.get("/member/remote_router/:id", remoteRouterIsp);
router.put("/mikrotik/update_remote/:id", updateRemoteIsp);

// Alur halaman pemetaan ODP (sama dengan platform vendor/member/*)
router.get("/member/list", listMember);
router.get("/member/session_history/:id", getSessionHistory);
router.put("/member/assign-odp", assignMemberToOdp);
router.put("/member/update-simple/:id", updateMemberSimple);
router.put("/member/update-location/:id", updateLocation);

router.get("/message_template/list", VendorMessageTemplate.getTemplateList);

export default router;
