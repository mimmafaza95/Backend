import SupportTicket from "../../models/SupportTicket.js";
import SupportMessage from "../../models/SupportMessage.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import AiSupportService from "../../services/AiSupportService.js";
import SocketIo from "../../helper/Socket-io.js";

export const listTickets = async (req, res) => {
  try {
    const { status, page = 1, pageSize = 10 } = req.query;
    const where = {};
    if (status) where.status = status;

    const { rows, count } = await SupportTicket.findAndCountAll({
      where,
      include: [
        {
          model: CompanyInformation,
          attributes: ["name", "email", "whatsappNo"],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: parseInt(pageSize),
      offset: (parseInt(page) - 1) * parseInt(pageSize),
    });

    return res.json({
      success: true,
      data: rows,
      total: count,
      page: parseInt(page),
      pageSize: parseInt(pageSize),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const ticketDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const ticket = await SupportTicket.findByPk(id, {
      include: [{ model: CompanyInformation }, { model: SupportMessage }],
      order: [[SupportMessage, "createdAt", "ASC"]],
    });

    if (!ticket) {
      return res
        .status(404)
        .json({ success: false, message: "Ticket not found" });
    }

    return res.json({
      success: true,
      data: ticket,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const adminReply = async (req, res) => {
  try {
    const { id } = req.params;
    const { content } = req.body;

    const ticket = await SupportTicket.findByPk(id);
    if (!ticket)
      return res
        .status(404)
        .json({ success: false, message: "Ticket not found" });

    // Save admin message
    const adminMsg = await SupportMessage.create({
      ticketId: id,
      senderRole: "admin",
      senderId: req.userId,
      content,
    });

    // If it was queued, promote it to active because admin is intervening
    if (ticket.status === "queued") {
      await ticket.update({ status: "active" });
    }

    // Emit socket event to notify vendor of admin message
    SocketIo.emit(`support_message_${ticket.companyId}`, adminMsg);

    return res.json({
      success: true,
      message: "Reply sent",
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const resolveTicket = async (req, res) => {
  try {
    const { id } = req.params;
    const ticket = await SupportTicket.findByPk(id);
    await AiSupportService.resolveTicket(id);

    // Emit socket event to notify vendor ticket is resolved
    if (ticket) {
      SocketIo.emit(`support_resolved_${ticket.companyId}`, { ticketId: id });
    }

    return res.json({
      success: true,
      message: "Ticket resolved. Next in queue promoted.",
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const deleteTicket = async (req, res) => {
  try {
    const { id } = req.params;
    const ticket = await SupportTicket.findByPk(id);
    if (!ticket)
      return res
        .status(404)
        .json({ success: false, message: "Ticket not found" });

    await ticket.destroy(); // This will also delete messages if CASCADE is set in migration/model

    return res.json({
      success: true,
      message: "Ticket deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
