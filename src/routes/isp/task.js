import express from "express";
import * as TaskVendor from "../../controller/vendor/taskController.js";
import * as StatusTaskVendor from "../../controller/vendor/statusTaskController.js";

const router = express.Router();

// Group (project) tugas
router.get("/task/group_list", TaskVendor.taskGroupList);
router.post("/task/group_create", TaskVendor.taskGroupCreate);
router.put("/task/group_update/:id", TaskVendor.taskGroupUpdate);
router.delete("/task/group_delete/:id", TaskVendor.taskGroupDelete);

// Task
router.get("/task/list/:id", TaskVendor.taskList);
router.post("/task/create", TaskVendor.taskCreate);
router.get("/task/detail/:id", TaskVendor.taskDetail);
router.put("/task/update/:id", TaskVendor.taskUpdate);
router.delete("/task/delete/:id", TaskVendor.taskDelete);

// Assign user (teknisi)
router.put("/task/update_user/:id", TaskVendor.taskUpdateUser);
router.post("/task/create_user", TaskVendor.taskCreateUser);
router.delete(
  "/task/delete_user/:taskManagementId/:userId",
  TaskVendor.taskDeleteUser,
);

// Replay / activity
router.get("/task/replay/list/:id", TaskVendor.taskReplayList);
router.post("/task/replay/create", TaskVendor.taskReplayCreate);
router.put("/task/replay/update/:id", TaskVendor.taskReplayUpdate);
router.delete("/task/replay/delete/:id", TaskVendor.taskReplayDelete);
router.get("/task/replay/like/:id", TaskVendor.taskReplayLike);
router.delete("/task/replay/like/:id", TaskVendor.taskReplayLikeDelete);

// Read status
router.get("/task/unread_count", TaskVendor.taskUnreadCount);
router.post("/task/mark_as_read/:id", TaskVendor.taskMarkAsRead);

// Attachments
router.post("/task/attachment/upload", TaskVendor.taskAttachmentUpload);
router.get("/task/attachment/list/:id", TaskVendor.taskAttachmentList);
router.delete("/task/attachment/delete/:id", TaskVendor.taskAttachmentDelete);

// Checklist
router.get("/task/checklist/list/:id", TaskVendor.taskChecklistList);
router.post("/task/checklist/create", TaskVendor.taskChecklistCreate);
router.put("/task/checklist/update/:id", TaskVendor.taskChecklistUpdate);
router.delete("/task/checklist/delete/:id", TaskVendor.taskChecklistDelete);
router.post("/task/checklist/reorder", TaskVendor.taskChecklistReorder);

// Mentions
router.post("/task/mention/create", TaskVendor.taskMentionCreate);

// Status task
router.get("/status_task/list", StatusTaskVendor.statusTaskList);
router.post("/status_task/create", StatusTaskVendor.statusTaskCreate);
router.put("/status_task/update", StatusTaskVendor.statusTaskUpdate);
router.delete("/status_task/delete/:id", StatusTaskVendor.statusTaskDelete);

export default router;
