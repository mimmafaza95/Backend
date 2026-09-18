import dotenv from "dotenv";
import { Op } from "sequelize";
import RekeningVendor from "../models/RekeningVendor.js";
import AiUsageLog from "../models/AiUsageLog.js";
import SocketIo from "../helper/Socket-io.js";

dotenv.config();

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const CONFIG = {
  enabled: (process.env.AI_BILLING_ENABLED ?? "true").toLowerCase() !== "false",
  usdToIdr: num(process.env.AI_USD_TO_IDR, 16500),
  markup: num(process.env.AI_MARKUP, 3),
  minCharge: num(process.env.AI_MIN_CHARGE, 25),
  freeQuota: num(process.env.AI_FREE_QUOTA, 50),
};

/**
 * Harga model (USD per 1 juta token) - acuan OpenCode Go (off-peak).
 * Bisa dioverride lewat env AI_MODEL_PRICES (JSON).
 *
 * CATATAN: Model GRATIS (harga $0) tetap dikenakan biaya ke user.
 * Selisih antara harga user dan biaya admin = profit.
 * Contoh: glm-5.3-flash gratis di OpenCode, tapi user tetap bayar Rp 25/pesan.
 */
const DEFAULT_MODEL_PRICES = {
  // === MODEL GRATIS (admin tidak bayar, user tetap bayar) ===
  "gemini-2.5-flash": { input: 0, output: 0, cached: 0, free: true },
  "glm-5.3-flash": { input: 0, output: 0, cached: 0, free: true },
  "glm-5.3": { input: 0, output: 0, cached: 0, free: true },
  "kimi-k3": { input: 0, output: 0, cached: 0, free: true },
  "kimi-k2.7-code": { input: 0, output: 0, cached: 0, free: true },
  "qwen3.8-max-preview": { input: 0, output: 0, cached: 0, free: true },

  // === MODEL BERBAYAR (harga ke OpenCode) ===
  "deepseek-v4-flash-vision-exp": { input: 0.15, output: 0.6, cached: 0.003 },
  "deepseek-v4-flash": { input: 0.15, output: 0.6, cached: 0.003 },
  "deepseek-v4.1-flash": { input: 0.15, output: 0.6, cached: 0.003 },
  "deepseek-v4-pro": { input: 0.66, output: 1.98, cached: 0.022 },
  "glm-5.2": { input: 1.4, output: 4.4, cached: 0.26 },
  "qwen3.8-flash": { input: 0.15, output: 0.47, cached: 0.016 },
  "qwen3.7-plus": { input: 0.4, output: 1.6, cached: 0.04 },
  "mimo-v2.5": { input: 0.14, output: 0.28, cached: 0.0028 },
  "mimo-v2.5-pro": { input: 0.435, output: 0.87, cached: 0.0036 },
  "minimax-m3": { input: 0.3, output: 1.2, cached: 0.06 },
  default: { input: 0.3, output: 1.2, cached: 0.03 },
};

let modelPrices = DEFAULT_MODEL_PRICES;
if (process.env.AI_MODEL_PRICES) {
  try {
    modelPrices = { ...DEFAULT_MODEL_PRICES, ...JSON.parse(process.env.AI_MODEL_PRICES) };
  } catch (e) {
    console.warn("AI_MODEL_PRICES tidak valid, pakai default");
  }
}

class AiBillingService {
  static getConfig() {
    return { ...CONFIG, modelPrices };
  }

  static getModelPrice(model) {
    return modelPrices[model] || modelPrices.default;
  }

  /**
   * Normalisasi usage dari respons OpenCode.
   */
  static extractUsage(raw) {
    const u = raw?.usage || {};
    const cached =
      num(u.prompt_cache_hit_tokens, 0) || num(u.prompt_tokens_details?.cached_tokens, 0);
    const promptTokens = num(u.prompt_tokens, 0);
    return {
      promptTokens,
      completionTokens: num(u.completion_tokens, 0),
      reasoningTokens: num(u.completion_tokens_details?.reasoning_tokens, 0),
      cachedTokens: cached,
      totalTokens: num(u.total_tokens, 0) || promptTokens + num(u.completion_tokens, 0),
      calls: 1,
    };
  }

  static sumUsage(a, b) {
    return {
      promptTokens: (a.promptTokens || 0) + (b.promptTokens || 0),
      completionTokens: (a.completionTokens || 0) + (b.completionTokens || 0),
      reasoningTokens: (a.reasoningTokens || 0) + (b.reasoningTokens || 0),
      cachedTokens: (a.cachedTokens || 0) + (b.cachedTokens || 0),
      totalTokens: (a.totalTokens || 0) + (b.totalTokens || 0),
      calls: (a.calls || 0) + (b.calls || 0),
    };
  }

  static emptyUsage() {
    return {
      promptTokens: 0,
      completionTokens: 0,
      reasoningTokens: 0,
      cachedTokens: 0,
      totalTokens: 0,
      calls: 0,
    };
  }

  /**
   * Hitung biaya (USD & IDR) dari usage.
   */
  static estimateCost(usage, model) {
    const price = AiBillingService.getModelPrice(model);
    const cached = Math.min(usage.cachedTokens || 0, usage.promptTokens || 0);
    const inputMiss = Math.max(0, (usage.promptTokens || 0) - cached);

    const costUsd =
      (inputMiss / 1e6) * price.input +
      (cached / 1e6) * price.cached +
      ((usage.completionTokens || 0) / 1e6) * price.output;

    const rawIdr = costUsd * CONFIG.usdToIdr * CONFIG.markup;
    const costIdr = Math.max(CONFIG.minCharge, Math.ceil(rawIdr));

    return {
      costUsd,
      costIdr,
      rawIdr,
      price,
    };
  }

  static async getBalance(userId) {
    const rekening = await RekeningVendor.findOne({ where: { userId } });
    return rekening ? Number(rekening.balance) || 0 : 0;
  }

  static async getFreeQuotaLeft(userId) {
    const used = await AiUsageLog.count({ where: { userId, isFree: true } });
    return Math.max(0, CONFIG.freeQuota - used);
  }

  /**
   * Cek apakah user boleh memakai AI (saldo cukup atau masih kuota gratis).
   */
  static async checkBalance(userId) {
    if (!CONFIG.enabled) {
      return { allowed: true, billingEnabled: false, balance: 0, freeQuotaLeft: 0 };
    }

    const balance = await AiBillingService.getBalance(userId);
    const freeQuotaLeft = await AiBillingService.getFreeQuotaLeft(userId);

    return {
      allowed: balance > 0 || freeQuotaLeft > 0,
      billingEnabled: true,
      balance,
      freeQuotaLeft,
    };
  }

  /**
   * Potong saldo & catat ledger. Atomik (anti minus).
   */
  static async charge(userId, usage, meta = {}) {
    if (!CONFIG.enabled) {
      return { charged: false, isFree: true, costIdr: 0, balance: 0 };
    }

    const balanceBefore = await AiBillingService.getBalance(userId);
    const freeQuotaLeft = await AiBillingService.getFreeQuotaLeft(userId);
    const isFree = freeQuotaLeft > 0;
    const model = meta.model || null;

    let costIdr = 0;
    let balanceAfter = balanceBefore;

    if (isFree) {
      costIdr = 0;
    } else {
      const estimate = AiBillingService.estimateCost(usage, model);
      costIdr = estimate.costIdr;

      const [affected] = await RekeningVendor.update(
        { balance: RekeningVendor.sequelize.literal(`balance - ${costIdr}`) },
        { where: { userId, balance: { [Op.gte]: costIdr } } },
      );

      if (affected === 0) {
        return {
          charged: false,
          isFree: false,
          insufficient: true,
          costIdr,
          balance: balanceBefore,
        };
      }

      balanceAfter = balanceBefore - costIdr;
    }

    const log = await AiUsageLog.create({
      userId,
      vendorMikrotikId: meta.vendorMikrotikId ?? null,
      sessionId: meta.sessionId ?? null,
      messageId: meta.messageId ?? null,
      model,
      promptTokens: usage.promptTokens || 0,
      completionTokens: usage.completionTokens || 0,
      reasoningTokens: usage.reasoningTokens || 0,
      cachedTokens: usage.cachedTokens || 0,
      totalTokens: usage.totalTokens || 0,
      costIdr,
      isFree,
      balanceBefore,
      balanceAfter,
    });

    // Broadcast real-time agar saldo di UI langsung ter-update
    try {
      SocketIo.sendToUser(userId, `ai_balance_update_${userId}`, {
        balance: balanceAfter,
        costIdr,
        isFree,
      });
    } catch (error) {
      // abaikan
    }

    return {
      charged: !isFree,
      isFree,
      costIdr,
      balance: balanceAfter,
      balanceBefore,
      balanceAfter,
      logId: log.id,
    };
  }

  static async getUsage(userId, { limit = 50, offset = 0 } = {}) {
    const { rows, count } = await AiUsageLog.findAndCountAll({
      where: { userId },
      order: [["id", "DESC"]],
      limit: parseInt(limit, 10) || 50,
      offset: parseInt(offset, 10) || 0,
      raw: true,
    });
    return { rows, count };
  }

  static async getSummary(userId) {
    const balance = await AiBillingService.getBalance(userId);
    const freeQuotaLeft = await AiBillingService.getFreeQuotaLeft(userId);
    const totalUsed = await AiUsageLog.count({ where: { userId } });
    const totalSpent =
      (await AiUsageLog.sum("costIdr", { where: { userId } })) || 0;

    return {
      balance,
      freeQuotaLeft,
      freeQuota: CONFIG.freeQuota,
      totalMessages: totalUsed,
      totalSpent: Number(totalSpent) || 0,
      billingEnabled: CONFIG.enabled,
    };
  }
}

export default AiBillingService;
