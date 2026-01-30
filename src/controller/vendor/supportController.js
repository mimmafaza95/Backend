import AiSupportService from "../../services/AiSupportService.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import SupportTicket from "../../models/SupportTicket.js";
import SupportMessage from "../../models/SupportMessage.js";
import SocketIo from "../../helper/Socket-io.js";
import { Op } from "sequelize";

export const getSupportChat = async (req, res) => {
  try {
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company profile not found" });
    }

    const ticket = await SupportTicket.findOne({
      where: {
        companyId: company.id,
        status: { [Op.in]: ["queued", "active"] },
      },
      include: [{ model: SupportMessage }],
      order: [
        ["createdAt", "DESC"],
        [SupportMessage, "createdAt", "ASC"],
      ],
    });

    let queuePosition = 0;
    if (ticket && ticket.status === "queued") {
      queuePosition =
        (await SupportTicket.count({
          where: {
            status: "queued",
            queueOrder: { [Op.lt]: ticket.queueOrder },
          },
        })) + 1;
    }

    return res.json({
      success: true,
      data: {
        ticket,
        queuePosition,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const sendSupportMessage = async (req, res) => {
  try {
    const { message } = req.body;
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company profile not found" });
    }

    const result = await AiSupportService.handleVendorMessage(
      company.id,
      message,
    );

    return res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

export const closeSupportSession = async (req, res) => {
  try {
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const ticket = await SupportTicket.findOne({
      where: {
        companyId: company.id,
        status: "active",
      },
    });

    if (ticket) {
      await AiSupportService.resolveTicket(ticket.id);
      // Emit socket event for resolution
      SocketIo.emit(`support_resolved_${company.id}`, { ticketId: ticket.id });
    }

    return res.json({
      success: true,
      message:
        "Sesi bantuan telah diselesaikan. Antrian dialihkan ke pengguna berikutnya.",
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
