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
import { sendNotifUser } from "../../helper/WebPush.js";
import { sendNotification, stripHtml } from "../../helper/HelperAll.js";
import Vendor from "../../models/Vendor.js";
import Member from "../../models/Member.js";
import SocketIo from "../../helper/Socket-io.js";
import WhatsappClient from "../../helper/WhatsapClient.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import UserPermissions from "../../models/UserPermissions.js";
import TaskAttachments from "../../models/TaskAttacments.js";
import TaskMention from "../../models/TaskMention.js";
import TaskChecklist from "../../models/TaskChecklist.js";
import {
  uploadFileFireBase,
  deleteFileFromFirebase,
} from "../../config/FireBaseStorage.js";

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

    includes.push({
      model: Vendor,
      attributes: ["id", "name"],
      where: {
        userId: req.userId,
      },
    });
    const taskGroupList = await TaskGroup.findAndCountAll({
      where: whereCondition,
      include: includes,
      offset: (page - 1) * pageSize,
      limit: pageSize,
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
    const { title, description, indexGroup, mikrotikId } = req.body;

    const getVendor = await Vendor.findOne({
      where: {
        vendorMikrotikId: mikrotikId,
      },
    });

    const taskGroup = await TaskGroup.create({
      title,
      description,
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
    const { title, description } = req.body;

    await TaskGroup.update(
      {
        title,
        description,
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
              include: {
                model: Users,
                attributes: ["id", "name", "email", "imageProfile"],
              },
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
            attributes: ["id", "name", "email", "imageProfile"],
          },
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
                attributes: ["id", "name", "email", "imageProfile"],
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
      dueDate = null,
      parentId = null,
    } = req.body;

    const getStatusTask = await StatusTask.findOne({
      where: {
        name: "Pending",
        userId: null,
      },
    });
    const task = await TaskManagement.create({
      taskGroupId,
      title,
      description,
      asignUserId,
      priority,
      statusTaskId: getStatusTask ? getStatusTask.id : null,
      dueDate,
      taskManagementId: parentId,
      transDate: DateTime.now().toFormat("yyyy-MM-dd"),
    });

    return res.json({
      success: true,
      message: "Tugas berhasil dibuat",
      data: task,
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
      const createLog = await TaskReplay.create({
        userId: getUser.id,
        name: getUser.name,
        message: `${getUser.name} Mengubah status tugas dari <b>${getTasks.status_task["name"]}</b> menjadi <b>${getStatusTask.name}</b>`,
        taskManagementId: id,
        replayType: "log",
      });

      const message = {
        icon: "success",
        title: "Perubahan Status Tugas",
        message: `${getUser.name} Mengubah status tugas dari ${getTasks.status_task["name"]} menjadi ${getStatusTask.name}`,
        type: "notif",
        isStore: false,
        isState: true,
        role: "vendor",
        stateSetType: "push",
        state: {
          key: "taskReplay",
          value: createLog,
        },
        store: [],
      };

      const getTask = await TaskManagement.findOne({
        attributes: ["id"],
        include: [
          {
            model: TaskAsignUser,
            attributes: ["userId"],
          },
        ],
        where: {
          id: id,
        },
      });

      let userIds = req["userChildId"] ? req["userChildId"] : req["userId"];

      let listUserId = getTask.task_asign_users.map((item) => item.userId);
      if (req["userChildId"]) {
        listUserId = listUserId.concat([Number(req.userId)]);
      }
      listUserId = listUserId.filter((val) => val != Number(userIds));
      await sendNotifUser(listUserId, message);
    }

    await TaskManagement.update(dataUpdate, { where: { id: id } });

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
    await TaskManagement.destroy({ where: { id } });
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
          attributes: ["id", "name", "email", "imageProfile"],
        },
        {
          model: TaskUserLike,
          include: [
            {
              model: Users,
              attributes: ["id", "name", "email", "imageProfile"],
            },
          ],
        },
        {
          model: TaskAttachments,
          include: [
            {
              model: Users,
              as: "uploader",
              attributes: ["id", "name", "email", "imageProfile"],
            },
          ],
        },
      ],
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
  try {
    const { message, taskManagementId, replayType = "message" } = req.body;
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
    console.log(getTask.memberId, "ini dia gaes");
    if (getTask.memberId) {
      const eventName = `message_member_${taskManagementId}`;
      console.log(
        `📡 Emitting to member, event: ${eventName}, taskId: ${taskManagementId}`,
      );
      SocketIo.emit(eventName, getReplay);
    } else {
      const messages = {
        icon: "success",
        title: `Catatan Baru - ${getReplay.task_management.title}`,
        message: stripHtml(message),
        type: "notif",
        isStore: false,
        isState: false,
        role: "vendor",
        url: `${process.env.HOST_FRONTEND}/vendor/task/${taskManagementId}`,
        stateSetType: "push",
        state: {
          key: "taskReplay",
          value: getReplay,
        },
        store: [],
      };
      let userIds = req["userChildId"] ? req["userChildId"] : req["userId"];

      let listUserId = getTask.task_asign_users.map((item) => item.userId);
      if (req["userChildId"]) {
        listUserId = listUserId.concat([Number(req.userId)]);
      }
      listUserId = listUserId.filter((val) => val != Number(userIds));

      await sendNotifUser([listUserId], messages);
    }

    return res.json({
      success: true,
      message: "Catatan berhasil di buat",
      data: getReplay,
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

export const taskReplayUpdate = async (req, res) => {
  try {
    const { id } = req.params;
    let bodyUpdate = {};
    Object.keys(req.body).forEach((key) => {
      if (req.body[key] !== undefined) {
        bodyUpdate[key] = req.body[key];
      }
    });
    await TaskReplay.update(bodyUpdate, { where: { id } });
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
    await TaskReplay.destroy({ where: { id } });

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

    const create = await TaskUserLike.create({
      userId: req["userChildId"] || req["userId"],
      taskReplayId: id,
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

    return res.json({
      success: true,
      message: "Catatan di sukai",
      data: getTaskReplay,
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

export const taskReplayLikeDelete = async (req, res) => {
  try {
    const { id } = req.params;
    await TaskUserLike.destroy({
      where: {
        taskReplayId: id,
        userId: req["userChildId"] || req["userId"],
      },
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

    await TaskReplay.create({
      userId: req["userChildId"] || req["userId"],
      name: saya.name,
      message: `${saya.name} Menambahkan ${getUser.name} ke tugas`,
      taskManagementId,
      replayType: "log",
    });

    sendNotification({
      title: `Tugas Di Tambahkan`,
      description: `${saya.name} Menambahkan Anda Ke Tugas`,
      slug: "task_management",
      payload: null,
      route: "/vendor/task/" + taskManagementId,
      userId: getUser.id,
    });

    const message = {
      icon: "success",
      title: "Tugas Di Tambahkan",
      message: `${saya.name} Menambahkan Anda Ke Tugas`,
      type: "notif",
      isStore: false,
    };

    const getPermission = await UserPermissions.findOne({
      where: {
        userId: getUser.id,
      },
    });

    const getSender = await WhatsappModule.findOne({
      where: {
        userId: req["userId"],
      },
    });

    if (getPermission?.whatsappNo && getSender?.token) {
      const getTask = await TaskManagement.findByPk(taskManagementId, {
        include: {
          model: StatusTask,
          attributes: ["id", "name"],
        },
      });
      const sendWa = await WhatsappClient.sendMessage(
        [
          {
            number: getPermission.whatsappNo,
            message: `*Tugas Di Tambahkan*\n\nHalo ${getUser.name},\n${saya.name} Menambahkan Anda Ke Tugas ${getTask.title} dengan status ${getTask.status_task?.name}\n\nSilahkan Cek Aplikasi Wiku Untuk Melihat Detail Tugas`,
          },
        ],
        getSender.token,
      );
      console.log(sendWa, "send wa");
    }

    await sendNotifUser([getUser.id], message);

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
    const timestamp = DateTime.now().toFormat("yyyyMMddHHmmss");
    const fileExtension = file.name.split(".").pop();
    const fileName = `task-attachments/${timestamp}-${Math.random()
      .toString(36)
      .substring(7)}.${fileExtension}`;

    const uploadResult = await uploadFileFireBase(file.tempFilePath, fileName);

    if (!uploadResult.success) {
      return res.status(400).json({
        success: false,
        message: uploadResult.message,
      });
    }

    const attachment = await TaskAttachments.create({
      fileName: file.name,
      filePath: fileName,
      fileType: file.mimetype,
      fileSize: file.size,
      fileUrl: uploadResult.url,
      previewUrl: file.mimetype.startsWith("image/") ? uploadResult.url : null,
      taskManagementId: taskManagementId || null,
      taskReplayId: taskReplayId || null,
      uploadedBy: userId,
    });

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

    return res.json({
      success: true,
      message: "File berhasil diupload",
      data: attachmentWithUploader,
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

    // Delete from Firebase
    if (attachment.filePath) {
      await deleteFileFromFirebase(attachment.filePath);
    }

    await TaskAttachments.destroy({ where: { id } });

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

    await TaskChecklist.destroy({ where: { id } });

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

      await sendNotification({
        title: `Anda di-mention dalam tugas`,
        description: `${currentUser.name} menyebut Anda dalam komentar tugas "${getReplay.task_management.title}"`,
        slug: "task_mention",
        payload: null,
        route: `/vendor/task/${getReplay.task_management.id}`,
        userId: userId,
      });

      await sendNotifUser([userId], {
        icon: "info",
        title: "Anda di-mention",
        message: `${currentUser.name} menyebut Anda dalam komentar`,
        type: "notif",
        isStore: false,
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
