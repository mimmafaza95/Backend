import MikrotikAssistantService from "../../services/MikrotikAssistantService.js";
import MikrotikAssistantSessionService from "../../services/MikrotikAssistantSessionService.js";
import OpencodeAiService from "../../services/OpencodeAiService.js";

export const getAssistantConfig = async (req, res) => {
  return res.json({
    success: true,
    data: OpencodeAiService.getConfig(),
  });
};

export const chatWithAssistant = async (req, res) => {
  try {
    const { message, history, sessionId } = req.body || {};
    const result = await MikrotikAssistantService.chat(
      req.params.id,
      message,
      history,
      sessionId || null,
      req.userId,
    );
    return res.status(result.success ? 200 : 400).json(result);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal memproses pesan",
    });
  }
};

export const listSessions = async (req, res) => {
  try {
    const sessions = await MikrotikAssistantSessionService.list(req.params.id, req.userId);
    return res.json({ success: true, data: sessions });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal mengambil daftar sesi",
    });
  }
};

export const createSession = async (req, res) => {
  try {
    const { title } = req.body || {};
    const session = await MikrotikAssistantSessionService.create(
      req.params.id,
      req.userId,
      title,
    );
    return res.json({ success: true, data: session });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal membuat sesi",
    });
  }
};

export const getSession = async (req, res) => {
  try {
    const result = await MikrotikAssistantSessionService.getMessages(
      req.params.sessionId,
      req.userId,
    );
    if (!result) {
      return res.status(404).json({ success: false, message: "Sesi tidak ditemukan" });
    }

    // Validasi ulang rekomendasi tersimpan agar mengikuti aturan whitelist terbaru.
    const messages = (result.messages || []).map((message) => {
      if (message.role === "assistant" && Array.isArray(message.recommendations)) {
        return {
          ...message,
          recommendations: MikrotikAssistantService.normalizeRecommendations(message.recommendations),
        };
      }
      return message;
    });

    return res.json({
      success: true,
      data: result.session,
      messages,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal mengambil sesi",
    });
  }
};

export const renameSession = async (req, res) => {
  try {
    const { title } = req.body || {};
    const session = await MikrotikAssistantSessionService.rename(
      req.params.sessionId,
      req.userId,
      title,
    );
    if (!session) {
      return res.status(404).json({ success: false, message: "Sesi tidak ditemukan" });
    }
    return res.json({ success: true, data: session });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal mengganti nama sesi",
    });
  }
};

export const deleteSession = async (req, res) => {
  try {
    const deleted = await MikrotikAssistantSessionService.remove(
      req.params.sessionId,
      req.userId,
    );
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Sesi tidak ditemukan" });
    }
    return res.json({ success: true, message: "Sesi dihapus" });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal menghapus sesi",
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
    const { actions, messageId } = req.body || {};
    const result = await MikrotikAssistantService.applyActions(req.params.id, actions);

    // Lempar output mentah ke AI, lalu simpan penjelasan AI sebagai pesan baru.
    let explanation = null;
    let explanationMessageId = null;

    if (Array.isArray(result.results) && result.results.length) {
      try {
        let sessionId = null;
        if (messageId) {
          sessionId = await MikrotikAssistantSessionService.getSessionIdByMessage(
            messageId,
            req.userId,
          );
        }

        const interpreted = await MikrotikAssistantService.interpretResults(
          actions,
          result.results,
          {
            userId: req.userId,
            vendorMikrotikId: req.params.id,
            sessionId,
          },
        );
        explanation = interpreted.explanation;

        if (explanation && sessionId) {
          const message = await MikrotikAssistantSessionService.addMessage(
            sessionId,
            "assistant",
            explanation,
            null,
            { type: "action_result", results: result.results },
          );
          explanationMessageId = message.id;
          await MikrotikAssistantSessionService.touch(sessionId);
        }
      } catch (error) {
        console.error("Interpret results error:", error);
      }
    }

    return res.status(result.success ? 200 : 400).json({
      ...result,
      explanation,
      explanationMessageId,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Gagal mengeksekusi perbaikan",
    });
  }
};
