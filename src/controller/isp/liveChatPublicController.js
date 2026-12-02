import { Op } from "sequelize";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import Vendor from "../../models/Vendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import TaskGroup from "../../models/TaskGroup.js";
import TaskManagement from "../../models/TaskManagement.js";
import TaskReplay from "../../models/TaskReplay.js";
import StatusTask from "../../models/StatusTask.js";
import SocketManager from "../../helper/Socket-io.js";
import { findMemberByPhone } from "../../helper/PhoneNumberHelper.js";

const CLOSED_STATUS = ["Selesai", "Ditolak", "Closed"];

async function getOrCreateLiveChatGroup(vendor) {
  const companyId = vendor?.companyInformationId;
  if (!companyId) return null;
  let group = await TaskGroup.findOne({
    where: { companyInformationId: companyId, title: "Live Chat Support" },
  });
  if (!group) {
    group = await TaskGroup.create({
      title: "Live Chat Support",
      description: "Percakapan Live Chat Vendor",
      companyInformationId: companyId,
      vendorId: vendor.id,
      transDate: new Date().toISOString().split("T")[0],
      indexGroup: 0,
    });
  }
  return group;
}

async function senderInfo(member) {
  if (!member?.userId) return { name: member?.username || "Pelanggan", userId: null };
  const u = await Users.findByPk(member.userId, { attributes: ["id", "name"] });
  return { name: u?.name || member.username || "Pelanggan", userId: u?.id || null };
}

export const startChat = async (req, res) => {
  try {
    const { vendorCode, whatsappNo, message } = req.body;
    if (!vendorCode || !whatsappNo || !message?.trim()) {
      return res.status(400).json({ success: false, message: "vendorCode, whatsappNo, dan message wajib diisi" });
    }

    const company = await CompanyInformation.findOne({ where: { vendorCode } });
    if (!company) return res.status(404).json({ success: false, message: "ISP tidak ditemukan" });

    const member = await findMemberByPhone(whatsappNo, Member);
    if (!member) return res.status(404).json({ success: false, message: "Nomor belum terdaftar sebagai pelanggan" });

    const vendor = await Vendor.findOne({ where: { userId: company.userId } });
    const pending = await StatusTask.findOne({ where: { name: "Pending", taskGroupId: null } });
    const closed = await StatusTask.findAll({ where: { name: { [Op.in]: CLOSED_STATUS }, taskGroupId: null } });

    let task = await TaskManagement.findOne({
      where: { memberId: member.id, statusTaskId: { [Op.notIn]: closed.map((s) => s.id) } },
      order: [["createdAt", "DESC"]],
    });

    if (!task) {
      const group = await getOrCreateLiveChatGroup(vendor);
      task = await TaskManagement.create({
        title: `Keluhan dari ${member.username || "Pelanggan"}`,
        description: "Keluhan pelanggan via pusat bantuan",
        statusTaskId: pending?.id || null,
        memberId: member.id,
        taskGroupId: group?.id || null,
      });
    }

    const sender = await senderInfo(member);
    const replay = await TaskReplay.create({
      name: sender.name,
      message: message.trim(),
      replayType: "message",
      channel: "web",
      taskManagementId: task.id,
      userId: sender.userId,
      isRead: false,
    });

    SocketManager.emit(`vendor_task_message_${task.id}`, replay.toJSON());

    return res.json({ success: true, data: { taskId: task.id } });
  } catch (e) {
    console.error("startChat error:", e);
    return res.status(500).json({ success: false, message: e.toString() });
  }
};

export const sendMessage = async (req, res) => {
  try {
    const { taskId, whatsappNo, message } = req.body;
    if (!taskId || !whatsappNo || !message?.trim()) {
      return res.status(400).json({ success: false, message: "taskId, whatsappNo, dan message wajib diisi" });
    }

    const member = await findMemberByPhone(whatsappNo, Member);
    if (!member) return res.status(404).json({ success: false, message: "Nomor belum terdaftar sebagai pelanggan" });

    const task = await TaskManagement.findOne({ where: { id: taskId, memberId: member.id } });
    if (!task) return res.status(404).json({ success: false, message: "Percakapan tidak ditemukan" });

    const sender = await senderInfo(member);
    const replay = await TaskReplay.create({
      name: sender.name,
      message: message.trim(),
      replayType: "message",
      channel: "web",
      taskManagementId: task.id,
      userId: sender.userId,
      isRead: false,
    });

    SocketManager.emit(`vendor_task_message_${task.id}`, replay.toJSON());

    return res.json({ success: true, data: replay });
  } catch (e) {
    console.error("sendMessage error:", e);
    return res.status(500).json({ success: false, message: e.toString() });
  }
};

export const getMessages = async (req, res) => {
  try {
    const { taskId } = req.params;
    const { whatsappNo } = req.query;
    if (!taskId || !whatsappNo) {
      return res.status(400).json({ success: false, message: "taskId dan whatsappNo wajib diisi" });
    }

    const member = await findMemberByPhone(whatsappNo, Member);
    if (!member) return res.status(404).json({ success: false, message: "Nomor belum terdaftar sebagai pelanggan" });

    const task = await TaskManagement.findOne({ where: { id: taskId, memberId: member.id } });
    if (!task) return res.status(404).json({ success: false, message: "Percakapan tidak ditemukan" });

    const messages = await TaskReplay.findAll({
      where: { taskManagementId: taskId, replayType: "message" },
      include: [{ model: Users, attributes: ["id", "name", "imageProfile", "role"] }],
      order: [["createdAt", "ASC"]],
    });

    return res.json({
      success: true,
      data: { rows: messages, task: { id: task.id, title: task.title } },
    });
  } catch (e) {
    console.error("getMessages error:", e);
    return res.status(500).json({ success: false, message: e.toString() });
  }
};
