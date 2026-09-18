import MikrotikAssistantSession from "../models/MikrotikAssistantSession.js";
import MikrotikAssistantMessage from "../models/MikrotikAssistantMessage.js";

class MikrotikAssistantSessionService {
  static buildTitle(message) {
    const text = String(message || "").replace(/\s+/g, " ").trim();
    if (!text) return "Percakapan Baru";
    return text.length > 60 ? `${text.slice(0, 57)}...` : text;
  }

  static async list(mikrotikId, userId) {
    return MikrotikAssistantSession.findAll({
      where: { vendorMikrotikId: mikrotikId, userId },
      order: [["updatedAt", "DESC"]],
      raw: true,
    });
  }

  static async create(mikrotikId, userId, title) {
    return MikrotikAssistantSession.create({
      vendorMikrotikId: mikrotikId,
      userId,
      title: title || "Percakapan Baru",
    });
  }

  static async findOwned(sessionId, userId) {
    return MikrotikAssistantSession.findOne({
      where: { id: sessionId, userId },
    });
  }

  static async getMessages(sessionId, userId) {
    const session = await MikrotikAssistantSessionService.findOwned(sessionId, userId);
    if (!session) return null;

    const messages = await MikrotikAssistantMessage.findAll({
      where: { sessionId },
      order: [["id", "ASC"]],
      raw: true,
    });

    return { session, messages };
  }

  static async getHistory(sessionId, limit = 10) {
    const messages = await MikrotikAssistantMessage.findAll({
      where: { sessionId },
      order: [["id", "DESC"]],
      limit,
      raw: true,
    });
    return messages.reverse().map((m) => ({ role: m.role, content: m.content }));
  }

  static async addMessage(sessionId, role, content, recommendations = null, meta = null) {
    return MikrotikAssistantMessage.create({
      sessionId,
      role,
      content,
      recommendations,
      meta,
    });
  }

  /**
   * Ambil sessionId dari sebuah pesan (dengan verifikasi kepemilikan user).
   */
  static async getSessionIdByMessage(messageId, userId) {
    const message = await MikrotikAssistantMessage.findByPk(messageId);
    if (!message) return null;

    const session = await MikrotikAssistantSession.findOne({
      where: { id: message.sessionId, userId },
    });
    return session ? session.id : null;
  }

  static async touch(sessionId) {
    await MikrotikAssistantSession.update(
      { updatedAt: new Date() },
      { where: { id: sessionId } },
    );
  }

  static async remove(sessionId, userId) {
    const session = await MikrotikAssistantSessionService.findOwned(sessionId, userId);
    if (!session) return false;

    await MikrotikAssistantMessage.destroy({ where: { sessionId } });
    await session.destroy();
    return true;
  }

  static async rename(sessionId, userId, title) {
    const session = await MikrotikAssistantSessionService.findOwned(sessionId, userId);
    if (!session) return null;

    if (title && String(title).trim()) {
      session.title = String(title).trim().slice(0, 120);
      await session.save();
    }
    return session;
  }
}

export default MikrotikAssistantSessionService;
