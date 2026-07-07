import express from "express";
import * as IspAuth from "../../controller/isp/authController.js";
import { checkRegister } from "../../controller/authentication.js";
const router = express.Router();

router.post("/register", IspAuth.ispRegister);
router.post("/check-register", checkRegister);

export default router;
