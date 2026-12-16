import TaskGroup from "../../models/TaskGroup.js";
import Sentry from "@sentry/node";
import TaskManagement from "../../models/TaskManagement.js";
import TaskReplay from "../../models/TaskReplay.js";
import { Op } from "sequelize";
import { DateTime } from "luxon";
import StatusTask from "../../models/StatusTask.js";
import TaskAsignUser from "../../models/TaskAsignUser.js";
import Users from "../../models/Users.js";
import TaskUserLike from "../../models/TaskUserLike.js";
import Vendor from "../../models/Vendor.js";
import SocketIo from "../../helper/Socket-io.js";
import TaskAttachments from "../../models/TaskAttacments.js";
import TaskMention from "../../models/TaskMention.js";
import TaskChecklist from "../../models/TaskChecklist.js";
import { uploadToGallery, deleteFromGallery } from "../../helper/GalleryHelper.js";
import { notifyTaskActivity } from "../../helper/TaskNotification.js";
import TaskRead from "../../models/TaskRead.js";
import db from "../../config/database.js";
import UserPermissions from "../../models/UserPermissions.js";
import { resolveVendorIds } from "../../helper/ispScope.js";

export const taskGroupList = async (req, res) => {
  try {
    const vendorId = req.vendorId;
    const { page = null, pageSize = null, search = null } = req.query;

    let whereCondition = {};
    if (search) {
      whereCondition = {
        [Op.or]: [
          { title: { [Op.like]: `%${search}%` } },
          { description: { [Op.like]: `%${search}%` } },
        ],
      };
    }

    let includes = [];
    if (req["userChildId"]) {
      includes = [
        {
          model: TaskManagement,
          required: true,
          attributes: [],
          include: [
            {
              model: TaskAsignUser,
              attributes: [],
              required: true,
              where: {
                userId: req["userChildId"],
              },
            },
          ],
        },
      ];
    }

    // Grup tugas hanya milik akun sendiri (mengikuti platform: vendor.userId = req.userId)
    // — grup buatan mitra tidak boleh tampil di sisi ISP, begitu pun sebaliknya.
    const vendorIds = await resolveVendorIds(req);
    includes.push({
      model: Vendor,
      attributes: ["id", "name"],
      where: {
        id: { [Op.in]: vendorIds.length ? vendorIds : [-1] },
      },
    });
    const options = {
      where: whereCondition,
      include: includes,
      order: [["indexGroup", "ASC"]],
    };
    if (page && pageSize) {
      options.offset = (Number(page) - 1) * Number(pageSize);
      options.limit = Number(pageSize);
    }
    const taskGroupList = await TaskGroup.findAndCountAll(options);

    const counts = await TaskManagement.findAll({
      attributes: ["taskGroupId", [db.fn("COUNT", db.col("task_management.id")), "taskCount"]],
      where: { taskManagementId: null },
      group: ["taskGroupId"],
      raw: true,
    });
    const countMap = {};
    counts.forEach((c) => {
      countMap[c.taskGroupId] = Number(c.taskCount);
    });
    taskGroupList.rows.forEach((g) => {
      g.dataValues.taskCount = countMap[g.id] || 0;
    });

    res.status(200).json({
      success: true,
      data: taskGroupList,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskGroupCreate = async (req, res) => {
  let validateData = [];
  try {
    // return res.json(req.body)
    // const vendorId = req.vendorId
    const { title, description, indexGroup, mikrotikId, icon = null } = req.body;

    // Dukung dua mode: lama (mikrotikId → cari vendor) dan baru (vendor milik akun sendiri).
    let getVendor = null;
    if (mikrotikId) {
      getVendor = await Vendor.findOne({
        where: {
          vendorMikrotikId: mikrotikId,
        },
      });
    }
    if (!getVendor) {
      getVendor = await Vendor.findOne({
        where: { userId: req.userId },
        order: [["id", "ASC"]],
      });
    }
    if (!getVendor) {
      return res.json({
        success: false,
        message: "Vendor tidak ditemukan untuk akun ini",
      });
    }

    const taskGroup = await TaskGroup.create({
      title,
      description,
      icon,
      vendorId: getVendor.id,
      transDate: DateTime.now().toFormat("yyyy-MM-dd"),
      indexGroup,
    });

    return res.json({
      success: true,
      message: "Grup tugas berhasil dibuat",
      data: taskGroup,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: error["name"] ?? "",
        error: validateData,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const taskGroupUpdate = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, icon } = req.body;

    await TaskGroup.update(
      {
        title,
        description,
        icon,
      },
      { where: { id } },
    );

    return res.json({
      success: true,
      message: "Grup tugas berhasil diubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskGroupBulkUpdate = async (req, res) => {
  try {
    const { taskGroupList } = req.body;
    for (let i = 0; i < taskGroupList.length; i++) {
      await TaskGroup.update(
        {
          indexGroup: i,
        },
        { where: { id: taskGroupList[i].id } },
      );
    }
    return res.json({
      success: true,
      message: "Grup tugas berhasil diubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskGroupDelete = async (req, res) => {
  try {
    const { id } = req.params;

    const groupStatuses = await StatusTask.findAll({
      where: { taskGroupId: id, userId: req.userId },
      attributes: ["id"],
      raw: true,
    });
    if (groupStatuses.length) {
      const statusIds = groupStatuses.map((s) => s.id);
      const pending = await StatusTask.findOne({
        where: { name: "Pending", userId: null, taskGroupId: null },
      });
      if (pending) {
        await TaskManagement.update(
          { statusTaskId: pending.id },
          { where: { taskGroupId: id, statusTaskId: statusIds } },
        );
      }
      await StatusTask.destroy({ where: { id: statusIds, userId: req.userId } });
    }

    await TaskGroup.destroy({ where: { id } });

    return res.json({
      success: true,
      message: "Grup tugas berhasil dihapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskList = async (req, res) => {
  try {
    const { id } = req.params;

    const { page = null, pageSize = null, search = null } = req.query;

    let whereCondition = {
      taskGroupId: id,
      taskManagementId: null,
    };

    if (search) {
      whereCondition = {
        taskGroupId: id,
        taskManagementId: null,
        [Op.or]: {
          title: { [Op.like]: `%${search}%` },
        },
      };
    }

    let whereUser = {};
    let required = false;
    if (req["userChildId"]) {
      required = true;
      whereUser = {
        userId: req["userChildId"],
      };
    }
    // return res.json(whereUser)
    let whereConditions = {
      where: whereCondition,
      include: [
        {
          model: StatusTask,
        },
        {
          model: TaskAsignUser,
          required: required,
          where: whereUser,
          include: {
            model: Users,
            attributes: ["id", "name", "email", "imageProfile"],
          },
        },
        {
          model : TaskRead,
          required : false
        }
      ],
      order: [["createdAt", "DESC"]],
    };

    if (page) {
      whereConditions.offset = (Number(page) - 1) * Number(pageSize);
      whereConditions.limit = Number(pageSize);
    }

    const countAll = await TaskManagement.count({
      where: whereCondition,
      include: [
        {
          model: StatusTask,
        },
      ],
      order: [["createdAt", "DESC"]],
    });
    const taskList = await TaskManagement.findAll({
      ...whereConditions,
      include: [
        ...whereConditions.include,
        {
          model: TaskManagement,
          as: "subtasks",
          include: [
            {
              model: StatusTask,
            },
            {
              model: TaskAsignUser,
              // Sub-akun hanya melihat subtask yang di-assign ke mereka
              required: required,
              where: whereUser,
              include: {
                model: Users,
                attributes: ["id", "name", "email", "imageProfile"],
              },
            },
            {
              model: TaskRead,
              required: false,
            },
          ],
        },
      ],
    });

    return res.json({
      success: true,
      data: {
        rows: taskList,
        count: countAll,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const task = await TaskManagement.findOne({
      where: { id },
      include: [
        {
          model: StatusTask,
        },
        {
          model: TaskAsignUser,
          include: {
            model: Users,
            attributes: ["id", "name", "email", "imageProfile", "isOnline"],
          },
        },
        {
          model: TaskAttachments,
          include: [
            {
              model: Users,
              as: "uploader",
              attributes: ["id", "name", "email", "imageProfile", "isOnline"],
            },
          ],
        },
        {
          model: TaskManagement,
          as: "subtasks",
          include: [
            {
              model: StatusTask,
            },
            {
              model: TaskAsignUser,
              include: {
                model: Users,
                attributes: ["id", "name", "email", "imageProfile", "isOnline"],
              },
            },
          ],
        },
      ],
    });
    return res.json({ success: true, data: task });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskCreate = async (req, res) => {
  let validateData = [];
  try {
    const {
      title,
      description,
      taskGroupId,
      asignUserId,
      priority,
      status,
      statusTaskId = null,
      dueDate = null,
      parentId = null,
    } = req.body;

    if (parentId) {
      const parent = await TaskManagement.findByPk(parentId);
      if (parent?.taskManagementId) {
        return res.json({
          success: false,
          message: "Subtask tidak bisa memiliki subtask",
        });
      }
    }

    let resolvedStatusId = statusTaskId;
    if (!resolvedStatusId) {
      const getStatusTask = await StatusTask.findOne({
        where: {
          name: "Pending",
          userId: null,
        },
      });
      resolvedStatusId = getStatusTask ? getStatusTask.id : null;
    }
    const task = await TaskManagement.create({
      taskGroupId,
      title,
      description,
      asignUserId,
      priority,
      statusTaskId: resolvedStatusId,
      dueDate,
      taskManagementId: parentId,
      transDate: DateTime.now().toFormat("yyyy-MM-dd"),
    });

    const getTask = await TaskManagement.findOne({
      where: { id: task.id },
      include: [
        { model: StatusTask },
        {
          model: TaskAsignUser,
          include: {
            model: Users,
            attributes: ["id", "name", "email", "imageProfile"],
          },
        },
      ],
    });

    SocketIo.emit(`task_created_${taskGroupId}`, getTask);

    return res.json({
      success: true,
      message: "Tugas berhasil dibuat",
      data: getTask,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: error["name"] ?? "",
        error: validateData,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const taskUpdate = async (req, res) => {
  let validateData = [];
  try {
    const { id } = req.params;
    // return res.json(id)
    // return res.json(req.body)
    let dataUpdate = {};
    Object.keys(req.body).forEach((key) => {
      if (key !== "id") {
        dataUpdate[key] = req.body[key];
      }
    });

    const getTasks = await TaskManagement.findByPk(id, {
      include: { model: StatusTask, attributes: ["name"] },
    });
    const getUser = await Users.findByPk(req["userChildId"] || req["userId"]);

    if (dataUpdate["statusTaskId"]) {
      const getStatusTask = await StatusTask.findByPk(
        dataUpdate["statusTaskId"],
      );

      const oldStatusName = getTasks?.status_task?.name || "Tanpa Status";
      const newStatusName = getStatusTask?.name || "Tanpa Status";
      const logMessage = `${getUser.name} Mengubah status tugas dari <b>${oldStatusName}</b> menjadi <b>${newStatusName}</b>`;

      const createLog = await TaskReplay.create({
        userId: getUser.id,
        name: getUser.name,
        message: logMessage,
        taskManagementId: id,
        replayType: "log",
      });

      await notifyTaskActivity({
        title: "Perubahan Status Tugas",
        message: logMessage,
        taskId: id,
        senderId: getUser.id,
        type: "success",
        vendorId: req["userId"],
        payload: { log: createLog },
      });

      // Broadcast status change log to activity feed
      SocketIo.emit(`vendor_task_message_${id}`, createLog);
    }

    await TaskManagement.update(dataUpdate, { where: { id: id } });

    const updatedTask = await TaskManagement.findOne({
      where: { id: id },
      include: [
        { model: StatusTask },
        {
          model: TaskAsignUser,
          include: {
            model: Users,
            attributes: ["id", "name", "email", "imageProfile"],
          },
        },
        {
          model: TaskManagement,
          as: "subtasks",
          include: [
            { model: StatusTask },
            {
              model: TaskAsignUser,
              include: {
                model: Users,
                attributes: ["id", "name", "email", "imageProfile"],
              },
            },
          ],
        },
      ],
    });

    SocketIo.emit(`task_updated_${updatedTask.taskGroupId}`, updatedTask);

    return res.json({
      success: true,
      message: "Tugas berhasil diubah",
    });
  } catch (error) {
    console.log(error, "ini error");
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: error["name"] ?? "",
        error: validateData,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const taskDelete = async (req, res) => {
  try {
    const { id } = req.params;
    const task = await TaskManagement.findByPk(id);
    const taskGroupId = task.taskGroupId;
    await TaskManagement.destroy({ where: { id } });

    SocketIo.emit(`task_deleted_${taskGroupId}`, { id });

    return res.json({
      success: true,
      message: "Tugas berhasil dihapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskReplayList = async (req, res) => {
  try {
    const { id } = req.params;

    const taskReplayList = await TaskReplay.findAll({
      where: { taskManagementId: id },
      include: [
        {
          model: TaskManagement,
        },
        {
          model: Users,
          attributes: ["id", "name", "email", "imageProfile", "isOnline", "role"],
        },
        {
          model: TaskUserLike,
          include: [
            {
              model: Users,
              attributes: ["id", "name", "email", "imageProfile", "isOnline"],
            },
          ],
        },
        {
          model: TaskAttachments,
          include: [
            {
              model: Users,
              as: "uploader",
              attributes: ["id", "name", "email", "imageProfile", "isOnline"],
            },
          ],
        },
      ],
      order: [["id", "ASC"]],
    });

    const me = req["userChildId"] || req["userId"];
    taskReplayList.forEach((row) => {
      row.dataValues.isMine = String(row.userId) === String(me);
    });

    return res.json({
      success: true,
      data: taskReplayList,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskReplayCreate = async (req, res) => {
  let isResponse = false;
  try {
    const { message, taskManagementId, replayType = "internal" } = req.body;
    const userId = req["userChildId"] || req["userId"];

    const getUser = await Users.findByPk(userId);
    const taskReplay = await TaskReplay.create({
      userId: getUser.id,
      name: getUser.name,
      message,
      taskManagementId,
      replayType,
    });

    const getReplay = await TaskReplay.findOne({
      where: {
        id: taskReplay.id,
      },
      include: [
        {
          model: TaskManagement,
        },
        {
          model: Users,
        },
        {
          model: TaskUserLike,
        },
      ],
    });

    const getTask = await TaskManagement.findOne({
      attributes: ["id", "title", "memberId"],
      include: [
        {
          model: TaskAsignUser,
          attributes: ["userId"],
        },
        {
          model: TaskGroup,
        },
      ],
      where: {
        id: taskManagementId,
      },
    });

    res.json({
      success: true,
      message: "Catatan berhasil di buat",
      data: getReplay,
    });
    isResponse = true;

    // 1. Always notify assigned task members (internal staff)
    await notifyTaskActivity({
      title: `${getUser.name} membalas di tugas ${getTask.title}`,
      message: message,
      taskId: taskManagementId,
      senderId: userId,
      vendorId: req["userId"],
      payload: { taskReplay: getReplay },
    });

    // 2. Always broadcast to internal Vendor Portal activity feed
    SocketIo.emit(`vendor_task_message_${taskManagementId}`, getReplay);

    // 3. Additionally broadcast to Member Portal if linked to a member and is a public message
    if (getTask.memberId && replayType === "message") {
      const eventName = `message_member_${taskManagementId}`;
      console.log(
        `📡 Emitting to member, event: ${eventName}, taskId: ${taskManagementId}`,
      );
      SocketIo.emit(eventName, getReplay);
    }
  } catch (error) {
    if (!isResponse) {
      console.log(error);
      Sentry.captureException(
        error?.["response"] ? JSON.stringify(error.response.data) : error,
      );
      return res.json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const taskReplayUpdate = async (req, res) => {
  try {
    const { id } = req.params;
    const currentUserId = req["userChildId"] || req["userId"];
    const existing = await TaskReplay.findByPk(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Catatan tidak ditemukan" });
    }
    if (String(existing.userId) !== String(currentUserId)) {
      return res.status(403).json({ success: false, message: "Tidak bisa mengubah komentar milik orang lain" });
    }
    let bodyUpdate = {};
    Object.keys(req.body).forEach((key) => {
      if (req.body[key] !== undefined) {
        bodyUpdate[key] = req.body[key];
      }
    });
    await TaskReplay.update(bodyUpdate, { where: { id } });
    const updatedReplay = await TaskReplay.findByPk(id);
    SocketIo.emit(`vendor_task_message_updated_${existing.taskManagementId}`, updatedReplay);
    return res.json({
      success: true,
      message: "Catatan berhasil di ubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskReplayDelete = async (req, res) => {
  try {
    const { id } = req.params;
    const getReplays = await TaskReplay.findByPk(id);
    if (!getReplays) {
      console.log(`❌ Replay ${id} not found for deletion`);
      return res.json({ success: false, message: "Catatan tidak ditemukan" });
    }
    const currentUserId = req["userChildId"] || req["userId"];
    if (String(getReplays.userId) !== String(currentUserId)) {
      return res.status(403).json({ success: false, message: "Tidak bisa menghapus komentar milik orang lain" });
    }
    const taskManagementId = getReplays.taskManagementId;
    console.log(`🗑️ Deleting replay ${id} from task ${taskManagementId}`);
    await TaskReplay.destroy({ where: { id } });

    console.log(
      `📤 Emitting delete event: vendor_task_message_deleted_${taskManagementId} with data:`,
      { id },
    );
    SocketIo.emit(`vendor_task_message_deleted_${taskManagementId}`, { id });

    return res.json({
      success: true,
      message: "Catatan berhasil di hapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskReplayLike = async (req, res) => {
  try {
    const { id } = req.params;
    const emoji = req.query.emoji || req.body?.emoji || "👍";
    const userId = req["userChildId"] || req["userId"];

    const replay = await TaskReplay.findByPk(id);
    if (!replay) {
      return res.json({ success: false, message: "Komentar tidak ditemukan" });
    }

    // Satu user hanya boleh punya 1 reaksi per komentar:
    // emoji sama → toggle off; emoji berbeda → ganti (yang lama dihapus).
    const mine = await TaskUserLike.findAll({ where: { taskReplayId: id, userId } });
    const same = mine.find((l) => (l.emoji || "👍") === emoji);
    if (same) {
      await same.destroy();
      SocketIo.emit(`vendor_task_message_liked_${replay.taskManagementId}`, {
        taskReplayId: id,
        userId,
        emoji,
        type: "remove",
      });
      return res.json({ success: true, message: "Reaksi dihapus", data: { type: "remove", emoji } });
    }

    if (mine.length) {
      await TaskUserLike.destroy({ where: { taskReplayId: id, userId } });
    }

    const create = await TaskUserLike.create({
      userId,
      taskReplayId: id,
      emoji,
    });

    const getTaskReplay = await TaskUserLike.findOne({
      where: {
        id: create.id,
      },
      include: [
        {
          model: Users,
          attributes: ["id", "name", "email", "imageProfile"],
        },
      ],
    });

    SocketIo.emit(`vendor_task_message_liked_${replay.taskManagementId}`, {
      taskReplayId: id,
      like: getTaskReplay,
      type: "add",
    });

    return res.json({
      success: true,
      message: "Reaksi disimpan",
      data: getTaskReplay,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskReplayLikeDelete = async (req, res) => {
  try {
    const { id } = req.params;
    const emoji = req.query.emoji || req.body?.emoji;
    const where = {
      taskReplayId: id,
      userId: req["userChildId"] || req["userId"],
    };
    if (emoji) where.emoji = emoji;
    await TaskUserLike.destroy({ where });
    const replay = await TaskReplay.findByPk(id);
    SocketIo.emit(`vendor_task_message_liked_${replay.taskManagementId}`, {
      taskReplayId: id,
      userId: req["userChildId"] || req["userId"],
      emoji,
      type: "remove",
    });

    return res.json({
      success: true,
      message: "Catatan di sukai dihapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskCreateUser = async (req, res) => {
  try {
    const { taskManagementId, userId } = req.body;

    const checkUser = await TaskAsignUser.findOne({
      where: { taskManagementId, userId },
    });
    if (checkUser) {
      return res.json({
        success: false,
        message: "User sudah ada di tugas",
      });
    }

    const getUser = await Users.findByPk(userId);
    const saya = await Users.findByPk(req["userChildId"] || req["userId"]);
    const create = await TaskAsignUser.create({
      taskManagementId,
      userId,
    });

    const getTask = await TaskAsignUser.findOne({
      where: { id: create.id },
      include: {
        model: Users,
        attributes: ["id", "name", "email", "imageProfile"],
      },
    });

    const getTaskMain = await TaskManagement.findByPk(taskManagementId);

    await TaskReplay.create({
      userId: req["userChildId"] || req["userId"],
      name: saya.name,
      message: `${saya.name} Menambahkan ${getUser.name} ke tugas`,
      taskManagementId,
      replayType: "log",
    });

    await notifyTaskActivity({
      title: "Tugas Di Tambahkan",
      message: `${saya.name} Menambahkan Anda Ke Tugas: <b>${getTaskMain.title}</b>`,
      taskId: taskManagementId,
      senderId: saya.id,
      receiverIds: [getUser.id],
      type: "success",
      vendorId: req["userId"],
    });

    if (getTaskMain) {
      SocketIo.emit(`task_updated_${getTaskMain.taskGroupId}`, getTaskMain);
    }
    SocketIo.emit(`vendor_task_message_${taskManagementId}`, {
      id: null,
      replayType: "log",
      message: `${saya.name} Menambahkan ${getUser.name} ke tugas`,
    });

    return res.json({
      success: true,
      message: "Tugas berhasil diubah",
      data: getTask,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskUpdateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { asignUserId } = req.body;

    await TaskAsignUser.destroy({ where: { taskManagementId: id } });
    for (let i = 0; i < asignUserId.length; i++) {
      await TaskAsignUser.create({
        taskManagementId: id,
        userId: asignUserId[i],
      });
    }

    const taskAsignUser = await TaskAsignUser.findAll({
      where: { taskManagementId: id },
      include: {
        model: Users,
        attributes: ["id", "name", "email", "imageProfile"],
      },
    });
    const taskForEmit = await TaskManagement.findByPk(id);
    if (taskForEmit) {
      SocketIo.emit(`task_updated_${taskForEmit.taskGroupId}`, taskForEmit);
    }
    return res.json({
      success: true,
      message: "Tugas berhasil diubah",
      data: taskAsignUser,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskDeleteUser = async (req, res) => {
  try {
    const { taskManagementId, userId } = req.params;
    await TaskAsignUser.destroy({ where: { taskManagementId, userId } });
    const taskForEmit = await TaskManagement.findByPk(taskManagementId);
    if (taskForEmit) {
      SocketIo.emit(`task_updated_${taskForEmit.taskGroupId}`, taskForEmit);
    }
    return res.json({
      success: true,
      message: "Tugas berhasil dihapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

// ==================== TASK ATTACHMENTS ====================

export const taskAttachmentUpload = async (req, res) => {
  try {
    const { taskManagementId, taskReplayId } = req.body;
    const userId = req["userChildId"] || req["userId"];

    if (!req.files || !req.files.file) {
      return res.status(400).json({
        success: false,
        message: "File tidak ditemukan",
      });
    }

    const file = req.files.file;
    const uploadResult = await uploadToGallery(file.tempFilePath, file.name, file.mimetype);

    if (!uploadResult.success) {
      return res.status(400).json({
        success: false,
        message: uploadResult.message,
      });
    }

    const attachment = await TaskAttachments.create({
      fileName: file.name,
      filePath: uploadResult.url,
      fileType: file.mimetype,
      fileSize: file.size,
      fileUrl: uploadResult.url,
      previewUrl: file.mimetype.startsWith("image/") ? uploadResult.url : null,
      taskManagementId: taskManagementId || null,
      taskReplayId: taskReplayId || null,
      uploadedBy: userId,
    });

    const fullReplay = null;

    // Refresh the attachment object with uploader info for the response
    const attachmentWithUploader = await TaskAttachments.findOne({
      where: { id: attachment.id },
      include: [
        {
          model: Users,
          as: "uploader",
          attributes: ["id", "name", "email", "imageProfile"],
        },
      ],
    });

    if (taskManagementId) {
      SocketIo.emit(
        `task_attachment_created_${taskManagementId}`,
        attachmentWithUploader,
      );
    }

    return res.json({
      success: true,
      message: "File berhasil diupload",
      data: attachmentWithUploader,
      replay: fullReplay || null,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskAttachmentList = async (req, res) => {
  try {
    const { id } = req.params;
    const { type = "task" } = req.query;

    if (!id || id === "undefined" || id === "null") {
      return res.json({
        success: true,
        data: [],
      });
    }

    let whereCondition = {};
    if (type === "task") {
      whereCondition.taskManagementId = id;
    } else if (type === "replay") {
      whereCondition.taskReplayId = id;
    } else {
      // If type is invalid, return empty to avoid leakage
      return res.json({
        success: true,
        data: [],
      });
    }

    const attachments = await TaskAttachments.findAll({
      where: whereCondition,
      include: [
        {
          model: Users,
          as: "uploader",
          attributes: ["id", "name", "email", "imageProfile"],
        },
      ],
      order: [["createdAt", "DESC"]],
    });

    return res.json({
      success: true,
      data: attachments,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskAttachmentDelete = async (req, res) => {
  try {
    const { id } = req.params;

    const attachment = await TaskAttachments.findByPk(id);
    if (!attachment) {
      return res.status(404).json({
        success: false,
        message: "Attachment tidak ditemukan",
      });
    }

    // Delete from Gallery
    if (attachment.fileUrl) {
      await deleteFromGallery(attachment.fileUrl);
    }

    await TaskAttachments.destroy({ where: { id } });

    SocketIo.emit(`task_attachment_deleted_${attachment.taskManagementId}`, {
      id,
    });

    return res.json({
      success: true,
      message: "Attachment berhasil dihapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

// ==================== TASK CHECKLIST ====================

export const taskChecklistList = async (req, res) => {
  try {
    const { id } = req.params;

    const checklists = await TaskChecklist.findAll({
      where: { taskManagementId: id },
      include: [
        {
          model: Users,
          as: "assignedUser",
          attributes: ["id", "name", "email", "imageProfile"],
        },
      ],
      order: [["sortOrder", "ASC"]],
    });

    return res.json({
      success: true,
      data: checklists,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskChecklistCreate = async (req, res) => {
  try {
    const { taskManagementId, title, assignedUserId = null } = req.body;

    // Get max sortOrder
    const maxOrder = await TaskChecklist.max("sortOrder", {
      where: { taskManagementId },
    });

    const checklist = await TaskChecklist.create({
      taskManagementId,
      title,
      assignedUserId,
      sortOrder: (maxOrder || 0) + 1,
    });

    const checklistWithUser = await TaskChecklist.findOne({
      where: { id: checklist.id },
      include: [
        {
          model: Users,
          as: "assignedUser",
          attributes: ["id", "name", "email", "imageProfile"],
        },
      ],
    });

    SocketIo.emit(`task_checklist_changed_${taskManagementId}`, { id: checklist.id, type: "create" });

    return res.json({
      success: true,
      message: "Checklist berhasil ditambahkan",
      data: checklistWithUser,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskChecklistUpdate = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, isCompleted, assignedUserId } = req.body;

    let updateData = {};
    if (title !== undefined) updateData.title = title;
    if (isCompleted !== undefined) updateData.isCompleted = isCompleted;
    if (assignedUserId !== undefined)
      updateData.assignedUserId = assignedUserId;

    await TaskChecklist.update(updateData, { where: { id } });

    const updatedChecklist = await TaskChecklist.findOne({
      where: { id },
      include: [
        {
          model: Users,
          as: "assignedUser",
          attributes: ["id", "name", "email", "imageProfile"],
        },
      ],
    });

    if (isCompleted) {
      const currentUser = await Users.findByPk(
        req["userChildId"] || req["userId"],
      );
      await notifyTaskActivity({
        title: "Checklist Selesai",
        message: `${currentUser.name} menyelesaikan item checklist <b>"${updatedChecklist.title}"</b>`,
        taskId: updatedChecklist.taskManagementId,
        senderId: currentUser.id,
        type: "success",
        vendorId: req["userId"],
      });
    }

    SocketIo.emit(`task_checklist_changed_${updatedChecklist.taskManagementId}`, { id, type: "update" });

    return res.json({
      success: true,
      message: "Checklist berhasil diubah",
      data: updatedChecklist,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskChecklistDelete = async (req, res) => {
  try {
    const { id } = req.params;

    const item = await TaskChecklist.findByPk(id);
    await TaskChecklist.destroy({ where: { id } });
    if (item) {
      SocketIo.emit(`task_checklist_changed_${item.taskManagementId}`, { id, type: "delete" });
    }

    return res.json({
      success: true,
      message: "Checklist berhasil dihapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskChecklistReorder = async (req, res) => {
  try {
    const { items } = req.body;

    for (const item of items) {
      await TaskChecklist.update(
        { sortOrder: item.sortOrder },
        { where: { id: item.id } },
      );
    }

    if (items.length) {
      const first = await TaskChecklist.findByPk(items[0].id);
      if (first) {
        SocketIo.emit(`task_checklist_changed_${first.taskManagementId}`, { type: "reorder" });
      }
    }

    return res.json({
      success: true,
      message: "Urutan checklist berhasil diubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

// ==================== TASK MENTIONS ====================

export const taskMentionCreate = async (req, res) => {
  try {
    const { taskReplayId, mentionedUserIds } = req.body;

    const mentions = [];
    for (const userId of mentionedUserIds) {
      const mention = await TaskMention.create({
        taskReplayId,
        mentionedUserId: userId,
      });
      mentions.push(mention);

      // Send notification to mentioned user
      const getReplay = await TaskReplay.findByPk(taskReplayId, {
        include: { model: TaskManagement, attributes: ["id", "title"] },
      });

      const currentUser = await Users.findByPk(
        req["userChildId"] || req["userId"],
      );

      await notifyTaskActivity({
        title: `${currentUser.name} menyebut anda di tugas ${getReplay.task_management.title}`,
        message: getReplay.message,
        taskId: getReplay.task_management.id,
        senderId: currentUser.id,
        receiverIds: [userId],
        type: "info",
        vendorId: req["userId"],
      });
    }

    return res.json({
      success: true,
      message: "Mention berhasil disimpan",
      data: mentions,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

// ==================== TASK READ STATUS ====================

export const taskUnreadCount = async (req, res) => {
  try {
    const userId = req["userChildId"] || req["userId"];
    const getPermission = await UserPermissions.findOne({
      where: { userId: userId },
    });

    const getVendor = await Vendor.findAll({
      where: {
        vendorMikrotikId: String(getPermission.mikrotikAccessList)
          .split(",")
          .map(Number),
      },
    });

    const vendorIds = getVendor.map((item) => item.id);
    let whereUser = {}
    if(req["userChildId"]){
      whereUser = { userId : req["userChildId"] }
    }
    const unreadCount = await TaskManagement.count({
      where: {
        id: {
          [Op.notIn]: db.literal(
            `(SELECT taskManagementId FROM task_read WHERE userId = ${userId})`,
          ),
        },
      },
      include: [
        {
          model: TaskGroup,
          where: { vendorId: { [Op.in]: vendorIds } },
          required: true,
        },
        {
          model : TaskAsignUser,
          where : whereUser,
          required : req["userChildId"] ? true : false
        }
      ],
    });

    return res.json({
      success: true,
      data: unreadCount,
    });
  } catch (error) {
    console.log(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const taskMarkAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req["userChildId"] || req["userId"];

    await TaskRead.findOrCreate({
      where: {
        taskManagementId: id,
        userId: userId,
      },
    });

    return res.json({
      success: true,
      message: "Tugas ditandai sebagai dibaca",
    });
  } catch (error) {
    console.log(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};
