import express from "express";
import { RoleIsp } from "../../middleware/RoleIsp.js";
import {
  listTeamMembers,
  createTeamMember,
  updateTeamMember,
  reorderTeamMembers,
  deleteTeamMember,
  listLandingContent,
  saveLandingContent,
  listGallery,
  createGallery,
  updateGallery,
  reorderGallery,
  deleteGallery,
} from "../../controller/isp/landingController.js";

const router = express.Router();

// Pengaturan tim landing page (khusus ISP — mitra ditolak RoleIsp)
router.get("/landing/team/list", RoleIsp, listTeamMembers);
router.post("/landing/team/create", RoleIsp, createTeamMember);
router.put("/landing/team/update/:id", RoleIsp, updateTeamMember);
router.put("/landing/team/reorder", RoleIsp, reorderTeamMembers);
router.delete("/landing/team/delete/:id", RoleIsp, deleteTeamMember);

// Pengaturan konten teks landing (judul, FAQ, dll — khusus ISP)
router.get("/landing/content/list", RoleIsp, listLandingContent);
router.post("/landing/content/save", RoleIsp, saveLandingContent);

// Pengaturan galeri landing (gambar + caption — khusus ISP)
router.get("/landing/gallery/list", RoleIsp, listGallery);
router.post("/landing/gallery/create", RoleIsp, createGallery);
router.put("/landing/gallery/update/:id", RoleIsp, updateGallery);
router.put("/landing/gallery/reorder", RoleIsp, reorderGallery);
router.delete("/landing/gallery/delete/:id", RoleIsp, deleteGallery);

export default router;
