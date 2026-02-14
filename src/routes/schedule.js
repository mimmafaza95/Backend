import express from "express";
import * as Schedule from "../controller/scheduleController.js";

const router = express.Router();

router.get("/vendor_subscription", Schedule.scheduleVendorSubscription);
router.get("/reminder_vendor", Schedule.reminderVendor);
router.get("/member_reminder", Schedule.scheduleBillingMember);
router.get("/reset_member_billing", Schedule.ResetMemberBillings);
router.get("/suspend_member", Schedule.checkSuspendMemberJob);
router.get("/due_date_reminder", Schedule.checkDueDateJob);
router.get("/backup_database", Schedule.backupDatabase);
router.get("/check_device", Schedule.checkDeviceFonnte);
router.get("/reactivate_paid_members", Schedule.reactivatePaidMembers);
router.get("/to_success_payment", Schedule.toSuccessPayment);
export default router;
