import express from "express";
import * as SmtpVendor from "../../controller/vendor/smtpController.js";
import * as VendorProfile from "../../controller/vendor/profileController.js";
import * as UserManage from "../../controller/vendor/permissionController.js";
import * as RoleManage from "../../controller/vendor/roleController.js";
import * as Settings from "../../controller/vendor/settings.js";
import * as MapModuleControl from "../../controller/isp/mapModuleController.js";

const router = express.Router();

// Reset password (mengikuti platform: /vendor/settings/reset_password)
router.post("/settings/reset_password", Settings.resetPassword);

// Profil & form pendaftaran
router.get("/profile/vendor_code", VendorProfile.getVendorCode);
router.get("/profile/register_form_config", VendorProfile.getRegisterFormConfig);
router.put("/profile/register_form_config", VendorProfile.updateRegisterFormConfig);
router.post("/profile/update", VendorProfile.updateProfileUser);
router.post("/profile/update_logo", VendorProfile.updateVendorLogo);

// SMTP
router.get("/smtp/get", SmtpVendor.getSmtpConfig);
router.get("/smtp/list", SmtpVendor.getSmtpConfig);
router.get("/smtp/google/auth", SmtpVendor.getGoogleAuthUrl);
router.post("/smtp/create", SmtpVendor.createSmtp);
router.put("/smtp/update/:id", SmtpVendor.updateSmtp);
router.delete("/smtp/delete/:id", SmtpVendor.deleteSmtp);
router.post("/smtp/test/:id", SmtpVendor.testSendEmail);

// Manajemen user & role (staff)
router.get("/user/list", UserManage.permissionList);
router.post("/user/create", UserManage.createUser);
router.put("/user/update/:id", UserManage.updateUser);
router.delete("/user/delete/:id", UserManage.deleteUsers);
router.get("/role/list", RoleManage.roleList);
router.get("/role/available", RoleManage.getAvailableRoles);
router.get("/role/detail/:id", RoleManage.roleDetail);
router.post("/role/create", RoleManage.createRole);
router.put("/role/update/:id", RoleManage.updateRole);
router.delete("/role/delete/:id", RoleManage.deleteRole);

// Map Modules (module sidebar peta ODP — simpan di DB, bukan localStorage)
router.get("/map_modules/list", MapModuleControl.getList);
router.post("/map_modules/create", MapModuleControl.createModule);
router.put("/map_modules/update/:id", MapModuleControl.updateModule);
router.put("/map_modules/toggle/:id", MapModuleControl.toggleModule);
router.delete("/map_modules/delete/:id", MapModuleControl.deleteModule);

// Data (item) di dalam module — foto, nama, deskripsi, relasi antar module
router.get("/map_module_items/list", MapModuleControl.getItemList);
router.post("/map_module_items/create", MapModuleControl.createItem);
router.put("/map_module_items/update/:id", MapModuleControl.updateItem);
router.delete("/map_module_items/delete/:id", MapModuleControl.deleteItem);

export default router;
