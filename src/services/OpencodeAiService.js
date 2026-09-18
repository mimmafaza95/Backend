import axios from "axios";
import dotenv from "dotenv";

dotenv.config();

const BASE_URL = (process.env.OPENCODE_BASE_URL || "https://opencode.ai/zen/go/v1").replace(/\/+$/, "");
const API_KEY = process.env.OPENCODE_GO_API_KEY;
const DEFAULT_MODEL = process.env.OPENCODE_MODEL || "union-alpha";
const DEFAULT_STYLE = (process.env.OPENCODE_API_STYLE || "messages").toLowerCase();
const DEFAULT_REASONING_EFFORT = process.env.OPENCODE_REASONING_EFFORT || "";

/**
 * Service terpisah untuk OpenCode Zen / Go.
 * Tidak menyentuh AiCustomerAnalysisService (Hugging Face) yang sudah berjalan.
 */
class OpencodeAiService {
  static isConfigured() {
    return Boolean(API_KEY && API_KEY.trim());
  }

  static getConfig() {
    return {
      baseUrl: BASE_URL,
      model: DEFAULT_MODEL,
      style: DEFAULT_STYLE,
      reasoningEffort: DEFAULT_REASONING_EFFORT || null,
      configured: OpencodeAiService.isConfigured(),
    };
  }

  /**
   * Kirim chat completion ke OpenCode Zen/Go.
   * Mendukung dua gaya endpoint:
   * - "chat"     => POST {base}/chat/completions (OpenAI compatible)
   * - "messages" => POST {base}/messages (Anthropic compatible)
   *
   * @param {Array<{role:string, content:string}>} messages
   * @param {object} options
   * @returns {Promise<{text:string, raw:object}>}
   */
  static async chat(messages, options = {}) {
    if (!OpencodeAiService.isConfigured()) {
      throw new Error("OPENCODE_GO_API_KEY belum dikonfigurasi di file .env");
    }

    const model = options.model || DEFAULT_MODEL;
    const style = (options.style || DEFAULT_STYLE).toLowerCase();
    const maxTokens = options.maxTokens || 6000;
    const reasoningEffort = options.reasoningEffort ?? DEFAULT_REASONING_EFFORT;
    const temperature = options.temperature ?? 0.3;
    const timeout = options.timeout || 120000;
    const sessionId =
      options.sessionId || `wiku-mikrotik-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    // Endpoint /messages (Anthropic-compatible) membutuhkan header "x-api-key",
    // sedangkan /chat/completions (OpenAI-compatible) membutuhkan "Authorization: Bearer".
    // Kirim keduanya agar kompatibel untuk semua model.
    const headers = {
      Authorization: `Bearer ${API_KEY}`,
      "x-api-key": API_KEY,
      "Content-Type": "application/json",
      "User-Agent": "wiku-mikrotik-assistant/1.0",
      "x-opencode-session": sessionId,
    };

    let url;
    let body;

    if (style === "messages") {
      const systemPrompt = messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n\n");
      const chatMessages = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));

      url = `${BASE_URL}/messages`;
      body = {
        model,
        max_tokens: maxTokens,
        temperature,
        messages: chatMessages,
      };
      if (systemPrompt) body.system = systemPrompt;
    } else {
      url = `${BASE_URL}/chat/completions`;
      body = {
        model,
        max_tokens: maxTokens,
        temperature,
        messages,
      };
      // Dukungan varian reasoning (mis. "low"/"none" untuk DeepSeek V4 Flash Vision Exp)
      if (reasoningEffort) {
        body.reasoning_effort = reasoningEffort;
      }
      // Paksa output JSON valid bila diminta (didukung provider Go).
      if (options.jsonMode) {
        body.response_format = { type: "json_object" };
      }
    }

    const { data } = await axios.post(url, body, { headers, timeout });

    let text = "";
    if (style === "messages") {
      if (Array.isArray(data?.content)) {
        text = data.content.map((c) => c?.text || "").join("");
      } else {
        text = data?.content || "";
      }
    } else {
      text = data?.choices?.[0]?.message?.content || "";
    }

    return { text, raw: data };
  }

  /**
   * Panggil chat dan paksa hasil berupa JSON. Tahan terhadap markdown code fence.
   */
  static async chatJson(messages, options = {}) {
    const { text, raw } = await OpencodeAiService.chat(messages, { ...options, jsonMode: true });
    const parsed = OpencodeAiService.extractJson(text);

    if (!parsed) {
      throw new Error("AI tidak mengembalikan JSON yang valid");
    }

    return { data: parsed, text, raw };
  }

  static extractJson(text) {
    if (!text || typeof text !== "string") return null;

    const cleaned = text
      .replace(/```json/gi, "```")
      .split("```")
      .map((part) => part.trim())
      .filter(Boolean);

    const candidates = [];
    const firstBrace = text.indexOf("{");
    const lastBrace = text.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      candidates.push(text.slice(firstBrace, lastBrace + 1));
    }
    candidates.push(...cleaned);

    for (const candidate of candidates) {
      try {
        return JSON.parse(candidate);
      } catch (_) {
        // lanjut ke kandidat berikutnya
      }
    }
    return null;
  }
}

export default OpencodeAiService;
