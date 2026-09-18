import AiBillingService from "../../services/AiBillingService.js";

export const getBalance = async (req, res) => {
  try {
    const summary = await AiBillingService.getSummary(req.userId);
    return res.json({ success: true, data: summary });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal mengambil saldo",
    });
  }
};

export const getUsage = async (req, res) => {
  try {
    const { limit, offset } = req.query;
    const { rows, count } = await AiBillingService.getUsage(req.userId, { limit, offset });
    return res.json({ success: true, data: rows, total: count });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal mengambil riwayat pemakaian",
    });
  }
};
