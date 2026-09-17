import { RouterOSAPI } from "node-routeros";
import * as Sentry from "@sentry/node";
import VendorMikrotik from "../models/VendorMikrotik.js";
import { decryptData, paramsLogins } from "../helper/HelperAll.js";
import OpencodeAiService from "./OpencodeAiService.js";

/**
 * Perintah READ-ONLY yang dipakai untuk mengumpulkan konteks router.
 * Semua dibungkus try/catch agar aman untuk RouterOS versi lama.
 */
const CONTEXT_COMMANDS = {
  identity: "/system/identity/print",
  resource: "/system/resource/print",
  clock: "/system/clock/print",
  ntpClient: "/system/ntp/client/print",
  health: "/system/health/print",
  logs: "/log/print",
  interfaces: "/interface/print",
  ethernet: "/interface/ethernet/print",
  wirelessRegistration: "/interface/wireless/registration-table/print",
  ipAddresses: "/ip/address/print",
  routes: "/ip/route/print",
  dns: "/ip/dns/print",
  dhcpServers: "/ip/dhcp-server/print",
  ipPools: "/ip/pool/print",
  firewallFilter: "/ip/firewall/filter/print",
  firewallNat: "/ip/firewall/nat/print",
  queues: "/queue/simple/print",
  pppProfiles: "/ppp/profile/print",
  pppSecrets: "/ppp/secret/print",
  hotspotUsers: "/ip/hotspot/user/print",
};

const MAX_ARRAY_ITEMS = 15;
const MAX_ACTIONS = 20;

const ALLOWED_PATH_PREFIXES = [
  "/ip/",
  "/interface/",
  "/system/",
  "/ppp/",
  "/queue/",
  "/routing/",
  "/ipv6/",
];

const FORBIDDEN_PATTERNS = [
  "/reset",
  "/reboot",
  "/shutdown",
  "/user",
  "/file",
  "/tool",
  "/backup",
  "/export",
  "/import",
  "/script",
  "/scheduler",
  "/certificate",
  "/remove",
  "/delete",
  "/uninstall",
];

const trimArray = (value, max = MAX_ARRAY_ITEMS) => {
  if (Array.isArray(value)) return value.slice(0, max);
  return value;
};

const formatBytes = (bytes) => {
  const num = Number(bytes);
  if (!num) return "0 B";
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(num) / Math.log(1024));
  return `${Math.round((num / Math.pow(1024, i)) * 100) / 100} ${sizes[i]}`;
};

const buildResourceSummary = (resource = {}) => {
  const freeMemory = parseInt(resource["free-memory"]) || 0;
  const totalMemory = parseInt(resource["total-memory"]) || 0;
  const freeHdd = parseInt(resource["free-hdd-space"]) || 0;
  const totalHdd = parseInt(resource["total-hdd-space"]) || 0;
  const memoryPercentage = totalMemory > 0 ? Math.round(((totalMemory - freeMemory) / totalMemory) * 100) : 0;
  const storagePercentage = totalHdd > 0 ? Math.round(((totalHdd - freeHdd) / totalHdd) * 100) : 0;

  return {
    uptime: resource.uptime || "-",
    cpuLoad: resource["cpu-load"] ?? "-",
    cpu: resource.cpu || "-",
    boardName: resource["board-name"] || "-",
    version: resource.version || "-",
    memoryPercentage,
    memoryUsed: formatBytes(totalMemory - freeMemory),
    memoryTotal: formatBytes(totalMemory),
    storagePercentage,
    storageUsed: formatBytes(totalHdd - freeHdd),
    storageTotal: formatBytes(totalHdd),
  };
};

class MikrotikAssistantService {
  static async getMikrotikConfig(mikrotikId) {
    const config = await VendorMikrotik.findByPk(mikrotikId, { raw: true, nest: true });
    if (!config) {
      throw new Error("Mikrotik tidak ditemukan");
    }
    return config;
  }

  static createClient(config) {
    return new RouterOSAPI({
      ...paramsLogins(config),
      timeout: 10000,
      keepalive: false,
    });
  }

  static async gatherContext(client) {
    const entries = Object.entries(CONTEXT_COMMANDS);
    const results = await Promise.all(
      entries.map(async ([key, command]) => {
        try {
          const data = await client.write(command);
          return [key, data];
        } catch (_) {
          return [key, []];
        }
      }),
    );

    const context = {};
    for (const [key, data] of results) {
      context[key] = trimArray(data, key === "logs" ? 40 : MAX_ARRAY_ITEMS);
    }
    return context;
  }

  static buildContextText(context, deviceName) {
    const resource = context.resource?.[0] || {};
    const identity = context.identity?.[0] || {};
    const resourceSummary = buildResourceSummary(resource);

    const sections = [
      `IDENTITAS: nama konfigurasi="${deviceName}", identity="${identity.name || "-"}"`,
      `RESOURCE: ${JSON.stringify(resourceSummary)}`,
      `CLOCK: ${JSON.stringify(context.clock?.[0] || {})}`,
      `NTP CLIENT: ${JSON.stringify(context.ntpClient?.[0] || {})}`,
      `HEALTH: ${JSON.stringify(context.health?.[0] || {})}`,
      `INTERFACES: ${JSON.stringify(context.interfaces)}`,
      `ETHERNET: ${JSON.stringify(context.ethernet)}`,
      `WIRELESS REGISTRATION: ${JSON.stringify(context.wirelessRegistration)}`,
      `IP ADDRESSES: ${JSON.stringify(context.ipAddresses)}`,
      `ROUTES: ${JSON.stringify(context.routes)}`,
      `DNS: ${JSON.stringify(context.dns)}`,
      `DHCP SERVERS: ${JSON.stringify(context.dhcpServers)}`,
      `IP POOLS: ${JSON.stringify(context.ipPools)}`,
      `FIREWALL FILTER: ${JSON.stringify(context.firewallFilter)}`,
      `FIREWALL NAT: ${JSON.stringify(context.firewallNat)}`,
      `QUEUES: ${JSON.stringify(context.queues)}`,
      `PPP PROFILES: ${JSON.stringify(context.pppProfiles)}`,
      `PPP SECRETS (${context.pppSecrets?.length || 0} total, sampel): ${JSON.stringify(
        trimArray(context.pppSecrets, 5),
      )}`,
      `HOTSPOT USERS (${context.hotspotUsers?.length || 0} total, sampel): ${JSON.stringify(
        trimArray(context.hotspotUsers, 5),
      )}`,
      `LOGS (terbaru): ${JSON.stringify(context.logs)}`,
    ];

    return sections.join("\n");
  }

  static validateAction(action) {
    if (!action || typeof action !== "object") {
      return { allowed: false, reason: "Aksi tidak valid" };
    }

    const path = typeof action.path === "string" ? action.path.trim() : "";
    const params = Array.isArray(action.params) ? action.params : [];

    if (!path.startsWith("/")) {
      return { allowed: false, reason: "Path perintah harus diawali '/'" };
    }

    const lowerPath = path.toLowerCase();

    if (!ALLOWED_PATH_PREFIXES.some((prefix) => lowerPath.startsWith(prefix))) {
      return { allowed: false, reason: `Path '${path}' tidak termasuk daftar aman` };
    }

    const forbidden = FORBIDDEN_PATTERNS.find((pattern) => lowerPath.includes(pattern));
    if (forbidden) {
      return { allowed: false, reason: `Perintah mengandung operasi terlarang '${forbidden}'` };
    }

    const invalidParam = params.find((p) => typeof p !== "string");
    if (invalidParam !== undefined) {
      return { allowed: false, reason: "Parameter perintah harus berupa string" };
    }

    return { allowed: true, reason: null };
  }

  static normalizeRecommendations(rawRecommendations) {
    if (!Array.isArray(rawRecommendations)) return [];

    return rawRecommendations.slice(0, MAX_ACTIONS).map((r) => {
      const action = {
        title: r?.title || "Perbaikan",
        reason: r?.reason || "",
        risk: r?.risk || "medium",
        path: r?.path || "",
        params: Array.isArray(r?.params) ? r.params : [],
        command: r?.command || "",
      };
      const validation = MikrotikAssistantService.validateAction(action);
      return {
        ...action,
        allowed: validation.allowed,
        blockedReason: validation.reason,
      };
    });
  }

  static normalizeAnalysis(raw) {
    const findings = Array.isArray(raw?.findings)
      ? raw.findings.map((f) => ({
          severity: f?.severity || "info",
          title: f?.title || "Temuan",
          detail: f?.detail || "",
        }))
      : [];

    return {
      health: raw?.health || "Unknown",
      summary: raw?.summary || "",
      findings,
      recommendations: MikrotikAssistantService.normalizeRecommendations(raw?.recommendations),
    };
  }

  static buildPrompt(contextText, deviceName) {
    const systemPrompt = `Anda adalah "Mikrotik Assistant", teknisi jaringan ISP senior yang ahli RouterOS.
Tugas Anda menganalisa konfigurasi dan kesehatan sebuah router MikroTik, lalu mengusulkan perbaikan.

ATURAN:
- Jawab HANYA dengan JSON valid, tanpa teks tambahan, tanpa markdown.
- Bahasa Indonesia profesional dan ringkas.
- Jangan mengusulkan perintah yang merusak (reset, reboot, remove, hapus user/file/script).
- Perintah perbaikan harus memakai konvensi API RouterOS node-routeros: path dipisah, parameter diawali '=' (contoh: "=.id=ether1", "=disabled=no").
- Jika router sehat dan tidak perlu perubahan, kosongkan "recommendations".
- Maksimal ${MAX_ACTIONS} rekomendasi.

Skema JSON:
{
  "health": "Sehat" | "Warning" | "Kritis",
  "summary": "ringkasan 1-3 kalimat",
  "findings": [
    { "severity": "critical" | "warning" | "info", "title": "judul singkat", "detail": "penjelasan teknis" }
  ],
  "recommendations": [
    {
      "title": "judul perbaikan",
      "reason": "alasan teknis",
      "risk": "low" | "medium" | "high",
      "path": "/interface/set",
      "params": ["=.id=ether1", "=disabled=no"],
      "command": "/interface/set .id=ether1 disabled=no"
    }
  ]
}`;

    const userPrompt = `Analisa router "${deviceName}" berikut. Fokus pada masalah nyata (resource tinggi, interface down yang penting, DNS/NTP salah, firewall mencurigakan, DHCP/route bermasalah).

DATA ROUTER:
${contextText}`;

    return { systemPrompt, userPrompt };
  }

  static buildChatSystemPrompt(contextText, deviceName) {
    return `Anda adalah "Mikrotik Assistant", teknisi jaringan ISP senior yang ahli RouterOS.
Anda sedang membantu teknisi mengelola router MikroTik bernama "${deviceName}".
Anda memiliki data router (read-only) pada bagian DATA ROUTER di bawah. Gunakan data itu untuk menjawab.
Jawab dengan Bahasa Indonesia profesional, jelas, dan praktis.

Jika pertanyaan user mengarah pada perbaikan masalah yang bisa dieksekusi, sertakan "recommendations" berisi perintah RouterOS yang aman. Perintah itu HANYA akan dijalankan setelah disetujui user, jadi jangan takut mengusulkan, tetapi tetap jangan usulkan perintah merusak (reset, reboot, remove, hapus user/file/script).
Jika tidak ada perbaikan yang perlu dijalankan, kosongkan "recommendations".

Balas HANYA dengan JSON valid, tanpa markdown, dengan skema:
{
  "reply": "jawaban Anda untuk user (boleh multi-baris)",
  "recommendations": [
    {
      "title": "judul perbaikan",
      "reason": "alasan teknis",
      "risk": "low" | "medium" | "high",
      "path": "/interface/set",
      "params": ["=.id=ether1", "=disabled=no"],
      "command": "/interface/set .id=ether1 disabled=no"
    }
  ]
}

Aturan perintah: gunakan konvensi API node-routeros, path dipisah, parameter diawali '=' (contoh "=.id=ether1", "=disabled=no"). Maksimal ${MAX_ACTIONS} rekomendasi.

DATA ROUTER:
${contextText}`;
  }

  /**
   * Chat interaktif dengan AI, memakai konteks router read-only.
   * Mengembalikan balasan teks + rekomendasi perbaikan (opsional).
   */
  static async chat(mikrotikId, message, history = []) {
    const config = await MikrotikAssistantService.getMikrotikConfig(mikrotikId);

    if (!OpencodeAiService.isConfigured()) {
      return {
        success: false,
        message: "OPENCODE_GO_API_KEY belum dikonfigurasi. Isi dulu di file .env backend.",
      };
    }

    if (!message || !String(message).trim()) {
      return { success: false, message: "Pesan tidak boleh kosong" };
    }

    let client = null;
    try {
      client = MikrotikAssistantService.createClient(config);
      await client.connect();

      const context = await MikrotikAssistantService.gatherContext(client);
      const contextText = MikrotikAssistantService.buildContextText(context, config.name);
      const systemPrompt = MikrotikAssistantService.buildChatSystemPrompt(contextText, config.name);

      const safeHistory = (Array.isArray(history) ? history : [])
        .slice(-10)
        .filter((m) => m && m.content)
        .map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: String(m.content),
        }));

      const { data } = await OpencodeAiService.chatJson(
        [
          { role: "system", content: systemPrompt },
          ...safeHistory,
          { role: "user", content: String(message) },
        ],
        { maxTokens: 8000, temperature: 0.3 },
      );

      const aiConfig = OpencodeAiService.getConfig();

      return {
        success: true,
        reply: data?.reply || "",
        recommendations: MikrotikAssistantService.normalizeRecommendations(data?.recommendations),
        meta: {
          model: aiConfig.model,
          generatedAt: new Date().toISOString(),
        },
      };
    } catch (error) {
      console.error("Mikrotik assistant chat error:", error);
      Sentry.captureException(error?.response?.data ? JSON.stringify(error.response.data) : error);
      return {
        success: false,
        message:
          error?.response?.data?.error?.message ||
          error.message ||
          "Gagal menghubungi AI. Periksa koneksi atau API key.",
      };
    } finally {
      if (client) {
        try {
          await client.close();
        } catch (_) {
          // abaikan
        }
      }
    }
  }

  /**
   * Diagnosa router: kumpulkan data read-only lalu minta analisa + usulan ke AI.
   */
  static async diagnose(mikrotikId) {
    const config = await MikrotikAssistantService.getMikrotikConfig(mikrotikId);

    if (!OpencodeAiService.isConfigured()) {
      return {
        success: false,
        message: "OPENCODE_GO_API_KEY belum dikonfigurasi. Isi dulu di file .env backend.",
      };
    }

    let client = null;
    try {
      client = MikrotikAssistantService.createClient(config);
      await client.connect();

      const context = await MikrotikAssistantService.gatherContext(client);
      const contextText = MikrotikAssistantService.buildContextText(context, config.name);
      const { systemPrompt, userPrompt } = MikrotikAssistantService.buildPrompt(contextText, config.name);

      const { data, raw } = await OpencodeAiService.chatJson(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        { maxTokens: 8000, temperature: 0.2 },
      );

      const analysis = MikrotikAssistantService.normalizeAnalysis(data);
      const aiConfig = OpencodeAiService.getConfig();

      return {
        success: true,
        analysis,
        meta: {
          model: aiConfig.model,
          generatedAt: new Date().toISOString(),
          contextCommands: Object.keys(CONTEXT_COMMANDS).length,
        },
      };
    } catch (error) {
      console.error("Mikrotik assistant diagnose error:", error);
      Sentry.captureException(error?.response?.data ? JSON.stringify(error.response.data) : error);
      return {
        success: false,
        message:
          error?.response?.data?.error?.message ||
          error.message ||
          "Gagal menganalisa MikroTik. Periksa koneksi atau API key.",
      };
    } finally {
      if (client) {
        try {
          await client.close();
        } catch (_) {
          // abaikan
        }
      }
    }
  }

  /**
   * Eksekusi aksi perbaikan yang sudah disetujui user.
   * Semua aksi divalidasi ulang terhadap whitelist sebelum dijalankan.
   */
  static async applyActions(mikrotikId, actions) {
    const config = await MikrotikAssistantService.getMikrotikConfig(mikrotikId);

    if (!Array.isArray(actions) || actions.length === 0) {
      return { success: false, message: "Tidak ada aksi yang dikirim" };
    }

    if (actions.length > MAX_ACTIONS) {
      return { success: false, message: `Maksimal ${MAX_ACTIONS} aksi per eksekusi` };
    }

    let client = null;
    const results = [];

    try {
      client = MikrotikAssistantService.createClient(config);
      await client.connect();

      for (const action of actions) {
        const validation = MikrotikAssistantService.validateAction(action);

        if (!validation.allowed) {
          results.push({
            title: action?.title || action?.path || "Aksi",
            path: action?.path || "",
            success: false,
            message: validation.reason,
          });
          continue;
        }

        try {
          await client.write(action.path, action.params || []);
          results.push({
            title: action?.title || action.path,
            path: action.path,
            params: action.params || [],
            success: true,
            message: "Berhasil dijalankan",
          });
        } catch (error) {
          results.push({
            title: action?.title || action.path,
            path: action.path,
            params: action.params || [],
            success: false,
            message: error?.toString?.() || "Gagal menjalankan perintah",
          });
        }
      }

      const successCount = results.filter((r) => r.success).length;
      return {
        success: successCount > 0,
        executed: results.length,
        successCount,
        results,
      };
    } catch (error) {
      console.error("Mikrotik assistant apply error:", error);
      Sentry.captureException(error?.response?.data ? JSON.stringify(error.response.data) : error);
      return {
        success: false,
        message: error.message || "Gagal mengeksekusi perbaikan",
        results,
      };
    } finally {
      if (client) {
        try {
          await client.close();
        } catch (_) {
          // abaikan
        }
      }
    }
  }
}

export default MikrotikAssistantService;
