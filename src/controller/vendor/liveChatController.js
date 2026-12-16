import { Op, Sequelize, fn, col } from "sequelize";
import Member from "../../models/Member.js";
import TaskManagement from "../../models/TaskManagement.js";
import TaskGroup from "../../models/TaskGroup.js";
import TaskReplay from "../../models/TaskReplay.js";
import TaskAsignUser from "../../models/TaskAsignUser.js";
import StatusTask from "../../models/StatusTask.js";
import WhatsappHistory from "../../models/WhatsappHistory.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import UserPermissions from "../../models/UserPermissions.js";
import SocketManager from "../../helper/Socket-io.js";
import WhatsappClient, {
  OUTBOUND_TEMPLATE_NAME,
  OUTBOUND_TEMPLATE_LANG,
  renderOutboundTemplate,
} from "../../helper/WhatsapClient.js";
import {
  normalizePhoneNumber,
  getPhoneNumberVariations,
  findMemberByPhone,
  formatPhoneNumberForDisplay
} from "../../helper/PhoneNumberHelper.js";
import { notifyTaskActivity } from "../../helper/TaskNotification.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
/**
 * Live Chat Controller
 * 
 * Menangani 2 tab:
 * 1. Tab Tugas - Task Management conversations dengan customer
 * 2. Tab WhatsApp - WhatsApp conversations (grouped by phone number)
 */

class LiveChatController {

  /* ========================================
   * TAB TUGAS (Task Management)
   * ======================================== */

  /**
   * GET /vendor/live-chat/tasks
   * List semua task aktif dengan customer (untuk tab Tugas)
   * Query params: page, pageSize, search
   */
  static async getTaskConversations(req, res) {
    try {
      const { page = 1, pageSize = 20, search } = req.query;
      const offset = (page - 1) * pageSize;
      
      // Determine actual user: sub akun (teknisi) atau owner
      const actualUserId = req.userChildId || req.userId;
      const isSubAccount = !!req.userChildId;

      const getCompany = await CompanyInformation.findOne({
        where : {
          userId : req.userId
        }
      })
      // Build where clause - ambil SEMUA task aktif dengan member
      const whereClause = {
        memberId: { [Op.not]: null }
      };

      // Exclude finished tasks
      const statusExclude = await StatusTask.findAll({
        where: {
          name: { [Op.in]: ["Selesai", "Ditolak", "Closed"] },
          taskGroupId: null
        }
      });
      const statusExcludeIds = statusExclude.map(s => s.id);
      if (statusExcludeIds.length > 0) {
        whereClause.statusTaskId = { [Op.notIn]: statusExcludeIds };
      }

      // Jika sub akun/teknisi, hanya tampilkan task yang di-assign ke mereka,
      // kecuali punya izin live_chat_view (boleh lihat semua keluhan).
      if (isSubAccount) {
        let canViewAll = false;
        const up = await UserPermissions.findOne({
          where: { userId: actualUserId },
          attributes: ["name"],
        });
        const perms = (up?.name || "").split(",").map((s) => s.trim());
        canViewAll = perms.includes("live_chat_view");

        if (!canViewAll) {
          whereClause[Op.and] = whereClause[Op.and] || [];
          whereClause[Op.and].push({
            id: {
              [Op.in]: Sequelize.literal(`(SELECT taskManagementId FROM task_asign_user WHERE userId = ${actualUserId})`)
            }
          });
        }
      }

      // Search customer name atau task title
      if (search) {
        whereClause[Op.or] = [
          { "$member.user.name$": { [Op.like]: `%${search}%` } },
          { "$member.username$": { [Op.like]: `%${search}%` } },
          { "$member.whatsappNo$": { [Op.like]: `%${search}%` } },
          { title: { [Op.like]: `%${search}%` } }
        ];
      }

      // Fetch tasks dengan filter by Vendor (sama seperti taskController)
      const tasks = await TaskManagement.findAndCountAll({
        where: whereClause,
        include: [
          {
            model: Member,
            required: false,
            include: [
              {
                model: Users,
                as: "user",
                attributes: ["id", "name", "email", "imageProfile"]
              },
              {
                model: Vendor,
                attributes: ["id", "name"],
                include : [
                  {
                    model : VendorMikrotik,
                    attributes: ["id", "name"]
                  }
                ]
              }
            ],
            attributes: ["id", "username", "whatsappNo", "customerCode"]
          },
          {
            model: StatusTask,
            attributes: ["id", "name", "color"]
          },
          {
            model: TaskAsignUser,
            include: [
              {
                model: Users,
                attributes: ["id", "name", "imageProfile", "isOnline"]
              }
            ],
            required: false
          },
          {
            model: TaskGroup,
            required: true,
            where : {
              companyInformationId : getCompany.id
            },
            attributes: []
          }
        ],
        order: [["updatedAt", "DESC"]],
        limit: parseInt(pageSize),
        offset: offset,
        distinct: true,
        subQuery: false
      });

      // Get latest message untuk setiap task secara terpisah
      const tasksWithLatest = await Promise.all(
        tasks.rows.map(async (task) => {
          const latestMessage = await TaskReplay.findOne({
            where: {
              taskManagementId: task.id,
              replayType: "message"
            },
            order: [["createdAt", "DESC"]],
            attributes: ["id", "message", "createdAt", "userId"]
          });

          const unreadCount = await TaskReplay.count({
            where: {
              taskManagementId: task.id,
              replayType: "message",
              isRead: false,
              userId: { [Op.not]: actualUserId }
            }
          });

          const taskJson = task.toJSON();
          taskJson.latestMessage = latestMessage;
          taskJson.unreadCount = unreadCount;

          return taskJson;
        })
      );

      return res.json({
        success: true,
        data: {
          rows: tasksWithLatest,
          count: tasks.count,
          page: parseInt(page),
          pageSize: parseInt(pageSize)
        }
      });
    } catch (error) {
      console.error("Error getting task conversations:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to get task conversations",
        error: error.message
      });
    }
  };

  /**
   * GET /vendor/live-chat/tasks/:taskId/messages
   * Messages untuk task tertentu (dengan pagination/infinite scroll)
   * Query params: page, pageSize
   */
  static async getTaskMessages(req, res) {
    try {
      const { taskId } = req.params;
      const { page = 1, pageSize = 20 } = req.query;
      const offset = (page - 1) * pageSize;

      // Verify task exists dan accessible
      const task = await TaskManagement.findOne({
        where: { id: taskId },
        include: [
          {
            model: Member,
            include: [
              {
                model: Users,
                as: "user",
                attributes: ["id", "name", "email"]
              }
            ]
          }
        ]
      });

      if (!task) {
        return res.status(404).json({
          success: false,
          message: "Task tidak ditemukan"
        });
      }

      // Fetch messages dengan pagination
      const messages = await TaskReplay.findAndCountAll({
        where: {
          taskManagementId: taskId,
          replayType: "message"
        },
        include: [
          {
            model: Users,
            attributes: ["id", "name", "email", "imageProfile", "isOnline", "role"]
          }
        ],
        order: [["createdAt", "DESC"]], // Newest first untuk infinite scroll
        limit: parseInt(pageSize),
        offset: offset,
        distinct: true
      });

      // Mark messages as read (kecuali yang dari user yang request)
      const actualUserId = req.userChildId || req.userId;
      await TaskReplay.update(
        { isRead: true },
        {
          where: {
            taskManagementId: taskId,
            isRead: false,
            userId: { [Op.not]: actualUserId }
          }
        }
      );

      // Emit socket event bahwa pesan sudah dibaca
      SocketManager.emit(`live_chat_read_${taskId}`, {
        taskId,
        readBy: actualUserId,
        timestamp: new Date().toISOString()
      });

      return res.json({
        success: true,
        data: {
          rows: messages.rows.reverse(), // Reverse ke ASC untuk display
          count: messages.count,
          page: parseInt(page),
          pageSize: parseInt(pageSize),
          task: {
            id: task.id,
            title: task.title,
            member: task.member
          }
        }
      });
    } catch (error) {
      console.error("Error getting task messages:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to get task messages",
        error: error.message
      });
    }
  };

  /**
   * POST /vendor/live-chat/tasks/:taskId/send
   * Kirim pesan ke customer (via web chat)
   * Body: message
   */
  static async sendTaskMessage(req, res) {
    try {
      const { taskId } = req.params;
      const { message } = req.body;

      if (!message || message.trim() === "") {
        return res.status(400).json({
          success: false,
          message: "Pesan tidak boleh kosong"
        });
      }

      // Verify task exists
      const task = await TaskManagement.findOne({
        where: { id: taskId },
        include: [
          {
            model: Member,
            attributes: ["id", "username", "whatsappNo"],
            include: [
              {
                model: Users,
                as: "user",
                attributes: ["id", "name", "email", "imageProfile"]
              }
            ]
          }
        ]
      });

      if (!task) {
        return res.status(404).json({
          success: false,
          message: "Task tidak ditemukan"
        });
      }

      // Determine actual user: sub akun (teknisi) atau owner
      const actualUserId = req.userChildId || req.userId;

      // Get user name
      const user = await Users.findByPk(actualUserId, {
        attributes: ["id", "name", "email", "imageProfile", "role"]
      });

      // Create TaskReplay
      const newMessage = await TaskReplay.create({
        name: user?.name || "Vendor Staff",
        message: message,
        replayType: "message",
        channel: "web",
        taskManagementId: taskId,
        userId: actualUserId,
        isRead: false
      });

      // Fetch full message dengan user info
      const fullMessage = await TaskReplay.findOne({
        where: { id: newMessage.id },
        include: [
          {
            model: Users,
            attributes: ["id", "name", "email", "imageProfile", "role"]
          }
        ]
      });

      // Emit socket event ke vendor portal
      SocketManager.emit(`vendor_task_message_${taskId}`, fullMessage.toJSON());

      // Emit socket event ke member portal (jika task punya memberId)
      if (task.memberId) {
        SocketManager.emit(`message_member_${taskId}`, {
          ...fullMessage.toJSON(),
          taskManagementId: taskId
        });
      }

      return res.json({
        success: true,
        data: fullMessage,
        message: "Pesan berhasil dikirim"
      });
    } catch (error) {
      console.error("Error sending task message:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to send message",
        error: error.message
      });
    }
  };

  /**
   * POST /vendor/live-chat/tasks/start
   * Start new task + chat ke customer
   * Body: memberId, title, description, assignedUserId (optional), message
   */
  static async startNewTask(req, res) {
    try {
      const { memberId, title, description, assignedUserId, message } = req.body;

      if (!memberId || !title || !message) {
        return res.status(400).json({
          success: false,
          message: "memberId, title, dan message wajib diisi"
        });
      }

      // Verify member exists
      const member = await Member.findOne({
        where: { id: memberId },
        include: [
          {
            model: Users,
            as: "user",
            attributes: ["id", "name", "email", "imageProfile"]
          }
        ],
        attributes: ["id", "username", "whatsappNo", "customerCode"]
      });

      if (!member) {
        return res.status(404).json({
          success: false,
          message: "Customer tidak ditemukan"
        });
      }

      // Get default status "Pending"
      const pendingStatus = await StatusTask.findOne({
        where: { name: "Pending", taskGroupId: null }
      });

      if (!pendingStatus) {
        return res.status(500).json({
          success: false,
          message: "Status task 'Pending' tidak ditemukan"
        });
      }

      // Determine actual user: sub akun (teknisi) atau owner
      const actualUserId = req.userChildId || req.userId;
      const isSubAccount = !!req.userChildId;

      // Find Vendor and Company to ensure TaskGroup linkage (crucial for list visibility)
      const vendor = await Vendor.findOne({ where: { userId: req.userId } });
      const companyId = vendor?.companyInformationId;

      let taskGroup = null;
      if (companyId) {
        taskGroup = await TaskGroup.findOne({
          where: { companyInformationId: companyId, title: "Live Chat Support" }
        });
        
        if (!taskGroup) {
          taskGroup = await TaskGroup.create({
            title: "Live Chat Support",
            description: "Percakapan Live Chat Vendor",
            companyInformationId: companyId,
            vendorId: vendor.id,
            transDate: new Date().toISOString().split('T')[0],
            indexGroup: 0
          });
        }
      }

      // Create TaskManagement with TaskGroup
      const newTask = await TaskManagement.create({
        title: title,
        description: description || `Chat dari ${member.user?.name}`,
        statusTaskId: pendingStatus.id,
        memberId: memberId,
        userId: actualUserId,
        taskGroupId: taskGroup?.id // Link to TaskGroup so it appears in list
      });

      // Assign ke teknisi
      if (assignedUserId) {
        // Jika ada assignedUserId dari form, gunakan itu
        await TaskAsignUser.create({
          taskManagementId: newTask.id,
          userId: assignedUserId
        });
      } else if (isSubAccount) {
        // Jika sub akun yang buat dan tidak ada assignedUserId, assign ke mereka
        await TaskAsignUser.create({
          taskManagementId: newTask.id,
          userId: actualUserId
        });
      }

      // Get user name
      const user = await Users.findByPk(actualUserId, {
        attributes: ["id", "name", "email", "imageProfile", "role"]
      });

      // Create first message
      const firstMessage = await TaskReplay.create({
        name: user?.name || "Vendor Staff",
        message: message,
        replayType: "message",
        channel: "web",
        taskManagementId: newTask.id,
        userId: actualUserId,
        isRead: false
      });

      // Fetch full message
      const fullMessage = await TaskReplay.findOne({
        where: { id: firstMessage.id },
        include: [
          {
            model: Users,
            attributes: ["id", "name", "email", "imageProfile", "role"]
          }
        ]
      });

      // Fetch full task with Member/User data to return to frontend
      const fullTask = await TaskManagement.findOne({
        where: { id: newTask.id },
        include: [
          {
            model: Member,
            include: [
              {
                model: Users,
                as: "user",
                attributes: ["id", "name", "email", "imageProfile"]
              }
            ],
            attributes: ["id", "username", "whatsappNo", "customerCode"]
          },
          {
            model: StatusTask,
            attributes: ["id", "name", "color"]
          }
        ]
      });

      // Emit socket events
      SocketManager.emit(`vendor_task_message_${newTask.id}`, fullMessage.toJSON());

      if (memberId) {
        SocketManager.emit(`message_member_${newTask.id}`, {
          ...fullMessage.toJSON(),
          taskManagementId: newTask.id
        });
      }

      // Notify assigned user
      if (assignedUserId) {
        await notifyTaskActivity({
          title: "Task Baru",
          message: `Task baru dibuat: ${title}`,
          taskId: newTask.id,
          senderId: actualUserId,
          receiverIds: [assignedUserId]
        });
      }

      return res.json({
        success: true,
        data: {
          task: fullTask, // Return full task object with Member/User data
          message: fullMessage
        },
        message: "Task baru berhasil dibuat"
      });
    } catch (error) {
      console.error("Error starting new task:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to start new task",
        error: error.message
      });
    }
  };

  /**
   * POST /vendor/live-chat/tasks/:taskId/transfer
   * Transfer task ke staff/teknisi lain
   * Body: assignedUserId, message (optional note)
   */
  static async transferTask(req, res) {
    try {
      const { taskId } = req.params;
      const { assignedUserId, message } = req.body;

      if (!assignedUserId) {
        return res.status(400).json({
          success: false,
          message: "assignedUserId wajib diisi"
        });
      }

      // Verify task exists
      const task = await TaskManagement.findOne({
        where: { id: taskId },
        include: [
          {
            model: Member,
            include: [
              {
                model: Users,
                as: "user",
                attributes: ["id", "name"]
              }
            ]
          }
        ]
      });

      if (!task) {
        return res.status(404).json({
          success: false,
          message: "Task tidak ditemukan"
        });
      }

      // Determine actual user: sub akun (teknisi) atau owner
      const actualUserId = req.userChildId || req.userId;

      // Get user info
      const user = await Users.findByPk(actualUserId, {
        attributes: ["id", "name", "email", "imageProfile", "role"]
      });

      // Remove old assignments
      await TaskAsignUser.destroy({
        where: { taskManagementId: taskId }
      });

      // Assign to new user
      await TaskAsignUser.create({
        taskManagementId: taskId,
        userId: assignedUserId
      });

      // Create log message
      const assignedUser = await Users.findByPk(assignedUserId, {
        attributes: ["id", "name"]
      });

      const logMessage = await TaskReplay.create({
        name: "System",
        message: message
          ? `🔄 Task ditransfer dari ${user?.name} ke ${assignedUser?.name}. Note: ${message}`
          : `🔄 Task ditransfer dari ${user?.name} ke ${assignedUser?.name}`,
        replayType: "log",
        taskManagementId: taskId,
        userId: actualUserId,
        isRead: false
      });

      // Notify assigned user
      await notifyTaskActivity({
        title: "Task Ditransfer",
        message: `Task ditransfer ke Anda: ${task.title}`,
        taskId: taskId,
        senderId: actualUserId,
        receiverIds: [assignedUserId]
      });

      // Emit socket event
      SocketManager.emit(`vendor_task_message_${taskId}`, logMessage.toJSON());
      SocketManager.emit(`live_chat_transfer_${taskId}`, {
        taskId,
        from: user?.name,
        to: assignedUser?.name,
        timestamp: new Date().toISOString()
      });

      return res.json({
        success: true,
        data: logMessage,
        message: `Task berhasil ditransfer ke ${assignedUser?.name}`
      });
    } catch (error) {
      console.error("Error transferring task:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to transfer task",
        error: error.message
      });
    }
  };

  /**
   * POST /vendor/live-chat/tasks/:taskId/mark-read
   * Mark all messages in task as read
   */
  static async markTaskRead(req, res) {
    try {
      const { taskId } = req.params;
      const actualUserId = req.userChildId || req.userId;

      await TaskReplay.update(
        { isRead: true },
        {
          where: {
            taskManagementId: taskId,
            isRead: false,
            userId: { [Op.not]: actualUserId }
          }
        }
      );

      SocketManager.emit(`live_chat_read_${taskId}`, {
        taskId,
        readBy: actualUserId,
        timestamp: new Date().toISOString()
      });

      return res.json({
        success: true,
        message: "Messages marked as read"
      });
    } catch (error) {
      console.error("Error marking task read:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to mark messages as read",
        error: error.message
      });
    }
  };

  /* ========================================
   * TAB WHATSAPP
   * ======================================== */

  /**
   * GET /vendor/live-chat/whatsapp/conversations
   * List WhatsApp conversations (grouped by phone number)
   * Query params: page, pageSize, search, deviceId (optional filter)
   */
  static async getWhatsAppConversations(req, res) {
    try {
      const { page = 1, pageSize = 20, search, deviceId } = req.query;
      const offset = (page - 1) * pageSize;

      // Get vendor untuk user ini
      const vendor = await Vendor.findOne({
        where: { userId: req.userId }
      });

      if (!vendor) {
        return res.status(404).json({
          success: false,
          message: "Vendor tidak ditemukan"
        });
      }

      // Get semua whatsapp devices milik vendor ini (hanya deviceType official)
      const vendorDevices = await WhatsappModule.findAll({
        where: { userId: vendor.userId, deviceType: "waba_official" },
        attributes: ['id']
      });

      const deviceIds = vendorDevices.map(d => d.id);

      if (deviceIds.length === 0) {
        return res.json({
          success: true,
          data: {
            rows: [],
            count: 0,
            page: parseInt(page),
            pageSize: parseInt(pageSize)
          }
        });
      }

      // Filter by device IDs milik vendor ini
      const whereClause = {
        whatsapp_module_id: { [Op.in]: deviceIds }
      };

      // Filter by specific device
      if (deviceId) {
        whereClause.whatsapp_module_id = deviceId;
      }

      // Get conversations grouped by phone number
      // We need to check both 'from' (incoming) and 'to' (outgoing)
      const phoneField = Sequelize.literal(`CASE WHEN isIncoming = 1 THEN \`from\` ELSE \`to\` END`);

      const conversations = await WhatsappHistory.findAll({
        attributes: [
          [phoneField, "phoneNumber"],
          [fn("MAX", col("createdAt")), "lastMessageAt"],
          [fn("COUNT", col("id")), "messageCount"],
          [fn("MAX", col("message")), "lastMessage"],
          [fn("MAX", col("id")), "lastMessageId"],
          [fn("SUM", Sequelize.literal("CASE WHEN isRead = 0 AND isIncoming = 1 THEN 1 ELSE 0 END")), "unreadCount"],
          [fn("MAX", col("whatsapp_module_id")), "deviceId"]
        ],
        where: whereClause,
        group: [phoneField],
        order: [[Sequelize.literal("lastMessageAt"), "DESC"]],
        limit: parseInt(pageSize),
        offset: offset,
        raw: true
      });

      // Filter by search (phone number)
      let filteredConversations = conversations;
      if (search) {
        const normalizedSearch = normalizePhoneNumber(search);
        filteredConversations = conversations.filter(c => {
          const normalizedPhone = normalizePhoneNumber(c.phoneNumber);
          return normalizedPhone && normalizedPhone.includes(normalizedSearch);
        });
      }

      // Enrich dengan member info dan device info
      const enrichedConversations = await Promise.all(
        filteredConversations.map(async (conv) => {
          // Find member by phone
          const phoneVariations = getPhoneNumberVariations(conv.phoneNumber);
          const member = await Member.findOne({
            where: {
              whatsappNo: { [Op.in]: phoneVariations }
            },
            include: [
              {
                model: Users,
                as: "user",
                attributes: ["id", "name", "email", "imageProfile"]
              }
            ],
            raw: true,
            nest: true
          });

          // Get device info
          const device = await WhatsappModule.findOne({
            where: { id: conv.deviceId },
            attributes: ["id", "name", "number", "deviceType"]
          });

          // Check if has active task
          const activeTask = member ? await TaskManagement.findOne({
            where: {
              memberId: member.id,
              statusTaskId: {
                [Op.notIn]: Sequelize.literal(`(SELECT id FROM status_task WHERE name IN ('Selesai', 'Ditolak', 'Closed'))`)
              }
            },
            attributes: ["id", "title"]
          }) : null;

          return {
            phoneNumber: conv.phoneNumber,
            phoneDisplay: formatPhoneNumberForDisplay(conv.phoneNumber),
            lastMessage: conv.lastMessage,
            lastMessageAt: conv.lastMessageAt,
            messageCount: parseInt(conv.messageCount),
            unreadCount: parseInt(conv.unreadCount) || 0,
            member: member ? {
              id: member.id,
              name: member.user?.name || "Unknown",
              imageProfile: member.user?.imageProfile,
              customerCode: member.customerCode
            } : null,
            device: device ? {
              id: device.id,
              name: device.name,
              type: device.deviceType
            } : null,
            hasActiveTask: !!activeTask,
            activeTask: activeTask
          };
        })
      );

      // Count total conversations - simplified
      const totalResult = await WhatsappHistory.findAll({
        attributes: [
          [Sequelize.literal("COUNT(DISTINCT CASE WHEN isIncoming = 1 THEN `from` ELSE `to` END)"), "totalCount"]
        ],
        where: whereClause,
        raw: true,
        plain: true
      });

      return res.json({
        success: true,
        data: {
          rows: enrichedConversations,
          count: parseInt(totalResult?.totalCount) || enrichedConversations.length,
          page: parseInt(page),
          pageSize: parseInt(pageSize)
        }
      });
    } catch (error) {
      console.error("Error getting WhatsApp conversations:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to get WhatsApp conversations",
        error: error.message
      });
    }
  };

  /**
   * GET /vendor/live-chat/whatsapp/:phone/messages
   * WhatsApp message history untuk phone number tertentu
   * Query params: page, pageSize
   */
  static async getWhatsAppMessages(req, res) {
    try {
      const { phone } = req.params;
      const { page = 1, pageSize = 50 } = req.query;
      const offset = (page - 1) * pageSize;

      const normalizedPhone = normalizePhoneNumber(phone);
      if (!normalizedPhone) {
        return res.status(400).json({
          success: false,
          message: "Nomor telepon tidak valid"
        });
      }

      const phoneVariations = getPhoneNumberVariations(normalizedPhone);

      // Fetch messages
      const messages = await WhatsappHistory.findAndCountAll({
        where: {
          [Op.or]: [
            { from: { [Op.in]: phoneVariations } },
            { to: { [Op.in]: phoneVariations } }
          ]
        },
        include: [
          {
            model: WhatsappModule,
            attributes: ["id", "name", "number", "deviceType"]
          }
        ],
        order: [["createdAt", "DESC"]],
        limit: parseInt(pageSize),
        offset: offset
      });

      // Mark incoming messages as read
      await WhatsappHistory.update(
        { isRead: true },
        {
          where: {
            [Op.or]: [
              { from: { [Op.in]: phoneVariations } },
              { to: { [Op.in]: phoneVariations } }
            ],
            isIncoming: true,
            isRead: false
          }
        }
      );

      // Find member
      const member = await Member.findOne({
        where: {
          whatsappNo: { [Op.in]: phoneVariations }
        },
        include: [
          {
            model: Users,
            as: "user",
            attributes: ["id", "name", "email"]
          }
        ]
      });

      return res.json({
        success: true,
        data: {
          rows: messages.rows.reverse(), // Reverse ke ASC
          count: messages.count,
          page: parseInt(page),
          pageSize: parseInt(pageSize),
          phone: normalizedPhone,
          phoneDisplay: formatPhoneNumberForDisplay(normalizedPhone),
          member: member ? {
            id: member.id,
            name: member.user?.name,
            customerCode: member.customerCode
          } : null
        }
      });
    } catch (error) {
      console.error("Error getting WhatsApp messages:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to get WhatsApp messages",
        error: error.message
      });
    }
  };

  /**
   * POST /vendor/live-chat/whatsapp/send
   * Kirim pesan WhatsApp
   * Body: phone, message, deviceId (optional - akan pakai device pertama jika tidak ada)
   */
  static async sendWhatsApp(req, res) {
    try {
      const { phone, message, deviceId } = req.body;

      if (!phone || !message) {
        return res.status(400).json({
          success: false,
          message: "phone dan message wajib diisi"
        });
      }

      const normalizedPhone = normalizePhoneNumber(phone);
      if (!normalizedPhone) {
        return res.status(400).json({
          success: false,
          message: "Nomor telepon tidak valid"
        });
      }

      // Get WhatsApp device
      // Device official/waba_official tidak butuh session aktif (status),
      // jadi status hanya berlaku untuk tipe device lain (baileys/fonnte/dll).
      const activeOrOfficial = {
        [Op.or]: [
          { status: 1 },
          { deviceType: { [Op.in]: ["waba_official", "waba_official"] } },
        ],
      };
      let device;
      if (deviceId) {
        device = await WhatsappModule.findOne({
          where: {
            id: deviceId,
            userId: req.userId,
            ...activeOrOfficial
          },
          include: [
            {
              model: Users,
              include: [
                {
                  model: CompanyInformation
                }
              ]
            }
          ]
        });
      } else {
        // Get first active device
        device = await WhatsappModule.findOne({
          where: {
            userId: req.userId,
            ...activeOrOfficial
          },
          include: [
            {
              model: Users,
              include: [
                {
                  model: CompanyInformation
                }
              ]
            }
          ],
          order: [["id", "ASC"]]
        });
      }

      if (!device) {
        return res.status(400).json({
          success: false,
          message: "Tidak ada perangkat WhatsApp aktif. Silakan aktifkan perangkat terlebih dahulu."
        });
      }

      // Cek 24h window: jika pelanggan chat masuk dalam 24 jam terakhir,
      // kirim sebagai text biasa. Di luar window → pakai template pembuka global.
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const recentIncoming = await WhatsappHistory.findOne({
        where: {
          isIncoming: true,
          from: normalizedPhone,
          createdAt: { [Op.gte]: twentyFourHoursAgo },
        },
      });

      const targetItem = {
        number: normalizedPhone,
        message: message
      };
      if (!recentIncoming) {
        const sanitizedWaMessage =
          String(message).replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1024) || "-";
        targetItem.templateName = OUTBOUND_TEMPLATE_NAME;
        targetItem.templateLanguage = OUTBOUND_TEMPLATE_LANG;
        targetItem.historyMessage = renderOutboundTemplate(sanitizedWaMessage);
      }

      // Send message via WhatsapClient
      const sendResult = await WhatsappClient.sendMessage(
        [targetItem],
        device.token,
        undefined,
        device.id
      );

      if (!sendResult.success) {
        return res.status(400).json({
          success: false,
          message: sendResult.message || "Gagal mengirim pesan WhatsApp"
        });
      }

      // Device official/waba_official: history sudah disimpan oleh WhatsappClient,
      // cukup emit refresh untuk live chat (hindari double-save).
      // Tipe device lain (baileys/fonnte/dll): history disimpan di sini.
      const isOfficialLike = device.deviceType === "waba_official" || device.deviceType === "waba_official";
      if (!isOfficialLike) {
        await WhatsappHistory.create({
          whatsapp_module_id: device.id,
          from: device.number || "VENDOR",
          to: normalizedPhone,
          message: message,
          type: targetItem.templateName ? "template" : "text",
          isIncoming: false,
          status: "sent"
        });
      }
      SocketManager.emit(`live_chat_whatsapp_${normalizedPhone}`, {
        phone: normalizedPhone,
        refresh: true
      });

      return res.json({
        success: true,
        message: sendResult.message || "Pesan WhatsApp berhasil dikirim"
      });
    } catch (error) {
      console.error("Error sending WhatsApp:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to send WhatsApp message",
        error: error.message
      });
    }
  };

  /**
   * POST /vendor/live-chat/whatsapp/:phone/create-task
   * Buat task dari chat WhatsApp
   * Body: title, description, assignedUserId (optional)
   */
  static async createTaskFromWhatsApp(req, res) {
    try {
      const { phone } = req.params;
      const { title, description, assignedUserId } = req.body;

      if (!title) {
        return res.status(400).json({
          success: false,
          message: "title wajib diisi"
        });
      }

      const normalizedPhone = normalizePhoneNumber(phone);
      if (!normalizedPhone) {
        return res.status(400).json({
          success: false,
          message: "Nomor telepon tidak valid"
        });
      }

      const phoneVariations = getPhoneNumberVariations(normalizedPhone);

      // Find member
      const member = await Member.findOne({
        where: {
          whatsappNo: { [Op.in]: phoneVariations }
        },
        include: [
          {
            model: Users,
            as: "user",
            attributes: ["id", "name"]
          }
        ]
      });

      if (!member) {
        return res.status(404).json({
          success: false,
          message: "Customer tidak ditemukan di database. Pastikan nomor WhatsApp sesuai."
        });
      }

      // Get default status "Pending"
      const pendingStatus = await StatusTask.findOne({
        where: { name: "Pending", taskGroupId: null }
      });

      if (!pendingStatus) {
        return res.status(500).json({
          success: false,
          message: "Status task 'Pending' tidak ditemukan"
        });
      }

      // Create task
      const actualUserId = req.userChildId || req.userId;
      const isSubAccount = !!req.userChildId;
      const newTask = await TaskManagement.create({
        title: title,
        description: description || `Task dari WhatsApp ${member.user?.name}`,
        statusTaskId: pendingStatus.id,
        memberId: member.id,
        userId: actualUserId
      });

      // Assign ke teknisi
      if (assignedUserId) {
        // Jika ada assignedUserId dari form, gunakan itu
        await TaskAsignUser.create({
          taskManagementId: newTask.id,
          userId: assignedUserId
        });
      } else if (isSubAccount) {
        // Jika sub akun yang buat dan tidak ada assignedUserId, assign ke mereka
        await TaskAsignUser.create({
          taskManagementId: newTask.id,
          userId: actualUserId
        });
      }

      // Link WhatsApp messages ke task ini
      await WhatsappHistory.update(
        {
          taskManagementId: newTask.id,
          memberId: member.id
        },
        {
          where: {
            [Op.or]: [
              { from: { [Op.in]: phoneVariations } },
              { to: { [Op.in]: phoneVariations } }
            ],
            taskManagementId: null
          }
        }
      );

      // Create first message di task
      const user = await Users.findByPk(actualUserId, {
        attributes: ["id", "name", "email", "imageProfile", "role"]
      });

      const firstMessage = await TaskReplay.create({
        name: user?.name || "Vendor Staff",
        message: `📱 Task dibuat dari percakapan WhatsApp dengan ${member.user?.name}`,
        replayType: "log",
        channel: "web",
        taskManagementId: newTask.id,
        userId: actualUserId,
        isRead: false
      });

      // Notify assigned user
      if (assignedUserId) {
        await notifyTaskActivity({
          title: "Task dari WhatsApp",
          message: `Task baru dari WhatsApp: ${title}`,
          taskId: newTask.id,
          senderId: actualUserId,
          receiverIds: [assignedUserId]
        });
      }

      return res.json({
        success: true,
        data: {
          task: newTask,
          member: {
            id: member.id,
            name: member.user?.name
          }
        },
        message: "Task berhasil dibuat dari WhatsApp"
      });
    } catch (error) {
      console.error("Error creating task from WhatsApp:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to create task from WhatsApp",
        error: error.message
      });
    }
  };

  /**
   * GET /vendor/live-chat/whatsapp/devices
   * List available WhatsApp devices untuk vendor
   */
  static async getWhatsAppDevices(req, res) {
    try {
      const actualUserId = req.userChildId || req.userId;
      const devices = await WhatsappModule.findAll({
        where: {
          userId: actualUserId,
          status: 1
        },
        attributes: ["id", "name", "number", "deviceType", "status"],
        order: [["id", "ASC"]]
      });

      return res.json({
        success: true,
        data: devices
      });
    } catch (error) {
      console.error("Error getting WhatsApp devices:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to get WhatsApp devices",
        error: error.message
      });
    }
  };

  /**
   * POST /vendor/live-chat/whatsapp/:phone/mark-read
   * Mark WhatsApp messages as read
   */
  static async markWhatsAppRead(req, res) {
    try {
      const { phone } = req.params;
      const normalizedPhone = normalizePhoneNumber(phone);
      const phoneVariations = getPhoneNumberVariations(normalizedPhone);
      const actualUserId = req.userChildId || req.userId;

      await WhatsappHistory.update(
        { isRead: true },
        {
          where: {
            [Op.or]: [
              { from: { [Op.in]: phoneVariations } },
              { to: { [Op.in]: phoneVariations } }
            ],
            isIncoming: true,
            isRead: false
          }
        }
      );

      SocketManager.emit(`live_chat_whatsapp_read_${normalizedPhone}`, {
        phone: normalizedPhone,
        readBy: actualUserId,
        timestamp: new Date().toISOString()
      });

      return res.json({
        success: true,
        message: "WhatsApp messages marked as read"
      });
    } catch (error) {
      console.error("Error marking WhatsApp read:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to mark WhatsApp messages as read",
        error: error.message
      });
    }
  };

  /* ========================================
   * WEBHOOK HANDLER
   * ======================================== */

  /**
   * POST /vendor/live-chat/webhook/whatsapp
   * Handle incoming WhatsApp messages dari webhook
   * This endpoint is PUBLIC (no auth required) but should validate signature
   */
  static async whatsappWebhook(req, res) {
    try {
      const webhookData = req.body;
      console.log("📱 WhatsApp Webhook Received:", JSON.stringify(webhookData));

      // Extract message data (sesuaikan dengan format webhook Anda)
      const { from, message, messageId, type, deviceToken } = webhookData;

      if (!from || !message) {
        return res.status(400).json({
          success: false,
          message: "Invalid webhook data"
        });
      }

      const normalizedPhone = normalizePhoneNumber(from);

      // Find WhatsApp device
      const device = await WhatsappModule.findOne({
        where: { token: deviceToken }
      });

      if (!device) {
        return res.status(404).json({
          success: false,
          message: "Device tidak ditemukan"
        });
      }

      // Save to history
      const savedMessage = await WhatsappHistory.create({
        whatsapp_module_id: device.id,
        from: normalizedPhone,
        to: device.number || "VENDOR",
        message: message,
        messageId: messageId || null,
        type: type || "text",
        isIncoming: true,
        status: "delivered",
        rawResponse: JSON.stringify(webhookData)
      });

      // Find member by phone
      const member = await findMemberByPhone(normalizedPhone, Member);

      if (member) {
        // Update memberId di history
        savedMessage.memberId = member.id;
        await savedMessage.save();

        // Check if member has active task
        const activeTask = await TaskManagement.findOne({
          where: {
            memberId: member.id,
            statusTaskId: {
              [Op.notIn]: Sequelize.literal(`(SELECT id FROM status_task WHERE name IN ('Selesai', 'Ditolak', 'Closed'))`)
            }
          },
          order: [["updatedAt", "DESC"]]
        });

        if (activeTask) {
          // Link message ke task
          savedMessage.taskManagementId = activeTask.id;
          await savedMessage.save();

          // Emit socket event ke vendor portal
          SocketManager.emit(`live_chat_whatsapp_incoming_${normalizedPhone}`, {
            ...savedMessage.toJSON(),
            member: {
              id: member.id,
              name: member.user?.name,
              customerCode: member.customerCode
            },
            task: {
              id: activeTask.id,
              title: activeTask.title
            }
          });
        } else {
          // No active task - just emit WhatsApp event
          SocketManager.emit(`live_chat_whatsapp_incoming_${normalizedPhone}`, {
            ...savedMessage.toJSON(),
            member: {
              id: member.id,
              name: member.user?.name,
              customerCode: member.customerCode
            },
            hasActiveTask: false
          });
        }
      } else {
        // Member tidak ditemukan - tetap emit event
        SocketManager.emit(`live_chat_whatsapp_incoming_${normalizedPhone}`, {
          ...savedMessage.toJSON(),
          member: null,
          hasActiveTask: false
        });
      }

      return res.json({
        success: true,
        message: "Webhook processed"
      });
    } catch (error) {
      console.error("Error processing WhatsApp webhook:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to process webhook",
        error: error.message
      });
    }
  };
}

export default LiveChatController;
