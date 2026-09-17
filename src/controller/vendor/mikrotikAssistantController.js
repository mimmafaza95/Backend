import MikrotikAssistantService from "../../services/MikrotikAssistantService.js";
import OpencodeAiService from "../../services/OpencodeAiService.js";

export const getAssistantConfig = async (req, res) => {
  return res.json({
    success: true,
    data: OpencodeAiService.getConfig(),
  });
};

export const chatWithAssistant = async (req, res) => {
  try {
    const { message, history } = req.body || {};
    const result = await MikrotikAssistantService.chat(req.params.id, message, history);
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal memproses pesan",
    });
  }
};

export const analyzeMikrotik = async (req, res) => {
  try {
    const result = await MikrotikAssistantService.diagnose(req.params.id);
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal menganalisa MikroTik",
    });
  }
};

export const applyMikrotikFix = async (req, res) => {
  try {
    const { actions } = req.body || {};
    const result = await MikrotikAssistantService.applyActions(req.params.id, actions);
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal mengeksekusi perbaikan",
    });
  }
};
