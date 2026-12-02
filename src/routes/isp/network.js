import express from "express";
import {
  getIspMikrotikList,
  createIspMikrotik,
  updateIspMikrotik,
  deleteIspMikrotik,
  testIspMikrotikConnection,
  getIspMikrotikSummary,
  getIspMikrotikHealth,
  getIspMikrotikProfileList,
  getIspMikrotikUserList,
} from "../../controller/isp/mikrotikController.js";
import { updateLocationMikrotik } from "../../controller/vendor/mikrotikController.js";
import * as Radius from "../../controller/vendor/radiusController.js";
import { RoleIsp } from "../../middleware/RoleIsp.js";

const router = express.Router();

router.get("/mikrotik/list", getIspMikrotikList);
router.post("/mikrotik/create", createIspMikrotik);
router.put("/mikrotik/update/:id", updateIspMikrotik);
router.put("/mikrotik/update-location/:id", updateLocationMikrotik);
router.delete("/mikrotik/delete/:id", deleteIspMikrotik);
router.post("/mikrotik/test_connection/:id", testIspMikrotikConnection);
router.get("/mikrotik/summary/:id", getIspMikrotikSummary);
router.get("/mikrotik/health/:id", getIspMikrotikHealth);
router.get("/mikrotik/list_profile", getIspMikrotikProfileList);
router.get("/mikrotik/list_users", getIspMikrotikUserList);

router.get("/radius/get", Radius.getRadius);
router.post("/radius/save", Radius.saveRadius);
router.get("/radius/logs", Radius.getRadiusLogs);

router.get("/radius/server_ips", Radius.getRadiusServerIps);
router.post("/radius/server_ips", RoleIsp, Radius.createRadiusServerIp);
router.put("/radius/server_ips/:id/default", RoleIsp, Radius.setDefaultRadiusServerIp);
router.put("/radius/server_ips/:id", RoleIsp, Radius.updateRadiusServerIp);
router.delete("/radius/server_ips/:id", RoleIsp, Radius.deleteRadiusServerIp);

export default router;
