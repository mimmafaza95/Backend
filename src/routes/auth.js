import express from "express"
import * as Auth from "../controller/authentication.js";
import { verifyToken } from "../middleware/verifyToken.js";
const router = express.Router();

router.post('/login',Auth.Login);
router.post('/member/login',Auth.MemberLogin);
router.post('/logout',verifyToken,Auth.LogOut)
router.post('/register',Auth.Register);
router.get('/check_verified',verifyToken,Auth.checkVerified)
router.post('/verify_otp',verifyToken,Auth.verifyOTp)
router.get('/generate_otp',verifyToken,Auth.generateCodeOtp)
router.post('/forgot_password',Auth.ForgotPasswords);
router.post('/verify_forgot_password_otp',Auth.verifyForgotPasswordOtp);
router.post('/reset_password',Auth.ResetPasswords)
router.post('/check_reset_token',Auth.checkResetToken);

router.get('/token',verifyToken,Auth.refreshTokenData);
export default router