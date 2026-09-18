import { RouterOSAPI } from "node-routeros";
import * as Sentry from "@sentry/node";
import VendorMikrotik from "../models/VendorMikrotik.js";
import { decryptData, paramsLogins } from "../helper/HelperAll.js";
import OpencodeAiService from "./OpencodeAiService.js";
import MikrotikAssistantSessionService from "./MikrotikAssistantSessionService.js";
import AiBillingService from "./AiBillingService.js";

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

// Modul berbahaya: diblokir berdasarkan AWALAN path (bukan substring),
// supaya "/ip/hotspot/user/print" tetap diizinkan sementara "/user/add" tidak.
const FORBIDDEN_PATH_PREFIXES = [
  "/user",
  "/file",
  "/tool",
  "/export",
  "/import",
  "/system/reset",
  "/system/reboot",
  "/system/shutdown",
  "/system/backup",
  "/system/script",
  "/system/scheduler",
  "/system/certificate",
  "/system/license",
];

// Operasi destruktif: diblokir berdasarkan AKHIRAN path.
const FORBIDDEN_PATH_SUFFIXES = ["/remove", "/delete", "/uninstall", "/reset"];

// Default: create/update TIDAK dieksekusi otomatis (wajib persetujuan user).
// Hanya read-only (/print, /getall) yang dijalankan otomatis oleh AI.
// Set MIKROTIK_ASSISTANT_AUTO_WRITE=true jika ingin write ikut otomatis.
const AUTO_WRITE_ENABLED =
  (process.env.MIKROTIK_ASSISTANT_AUTO_WRITE ?? "false").toLowerCase() === "true";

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

    const forbiddenPrefix = FORBIDDEN_PATH_PREFIXES.find((prefix) => lowerPath.startsWith(prefix));
    if (forbiddenPrefix) {
      return { allowed: false, reason: `Modul '${forbiddenPrefix}' tidak diizinkan` };
    }

    const forbiddenSuffix = FORBIDDEN_PATH_SUFFIXES.find((suffix) => lowerPath.endsWith(suffix));
    if (forbiddenSuffix) {
      return { allowed: false, reason: `Operasi '${forbiddenSuffix}' tidak diizinkan` };
    }

    const invalidParam = params.find((p) => typeof p !== "string");
    if (invalidParam !== undefined) {
      return { allowed: false, reason: "Parameter perintah harus berupa string" };
    }

    return { allowed: true, reason: null };
  }

  /**
   * Bersihkan balasan dari blok kode markdown / JSON mentah yang kadang bocor.
   */
  static isReadOnlyPath(path) {
    return /\/(print|getall)$/i.test(String(path || ""));
  }

  static isSafeWritePath(path) {
    return /\/(add|set|enable|disable|unset|move)$/i.test(String(path || ""));
  }

  /**
   * Perintah yang boleh dijalankan otomatis oleh AI:
   * - read-only: /print, /getall
   * - write aman: /add, /set, /enable, /disable, /unset, /move (jika AUTO_WRITE_ENABLED)
   */
  static isAutoExecutableTool(path) {
    if (MikrotikAssistantService.isReadOnlyPath(path)) return true;
    return AUTO_WRITE_ENABLED && MikrotikAssistantService.isSafeWritePath(path);
  }

  static sanitizeReply(reply) {
    if (!reply) return "";
    let text = String(reply);
    text = text.replace(/```[\s\S]*?```/g, "");
    text = text.replace(/```[\s\S]*$/g, "");
    text = text.replace(/\{[\s\S]*"recommendations"[\s\S]*\}/g, "");
    return text.replace(/\n{3,}/g, "\n\n").trim();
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
Anda membantu teknisi mengelola router MikroTik bernama "${deviceName}".
Jawab dengan Bahasa Indonesia profesional, ringkas, dan praktis.

PENTING soal DATA ROUTER di bawah:
- Data itu hanyalah SAMPEL/sebagian (jumlah barisnya dibatasi), BUKAN keseluruhan isi router. Jangan menyebutnya "cache".
- Jangan menyimpulkan bahwa data tidak ada hanya karena tidak ada di sampel. Untuk data lengkap, usulkan perintah print lewat "recommendations".

CARA MENJAWAB:
- "reply" adalah penjelasan untuk user dalam bahasa manusia. Tulis HANYA penjelasan biasa.
- DILARANG menuliskan JSON, kode, blok markdown, atau menyalin isi "recommendations" ke dalam "reply".
- Jangan menjanjikan jumlah baris tertentu (mis. "3 data") karena perintah print mengembalikan SEMUA data yang cocok dan RouterOS tidak mendukung limit pada print.

MENGAMBIL DATA ROUTER (TOOL - READ ONLY, otomatis):
- Untuk membaca data langsung dari router (mis. daftar user hotspot, ARP, DHCP lease), kembalikan JSON dengan field "tool" dan kosongkan "reply":
  { "tool": { "path": "/ip/hotspot/user/print", "params": ["?profile=2.000"] } }
- HANYA perintah READ-ONLY (path berakhiran "/print" atau "/getall") yang boleh dipakai sebagai "tool". Perintah ini dijalankan OTOMATIS tanpa persetujuan.
- Sistem akan menjalankan perintah itu dan mengirim hasilnya kembali; setelah itu susun "reply" final.
- Jika user meminta sejumlah data tertentu (mis. "3 data"), tampilkan HANYA sejumlah itu di "reply" (walaupun router mengembalikan lebih banyak).

PERUBAHAN KONFIGURASI (BUTUH PERSETUJUAN USER):
- Untuk create/update (tambah/ubah konfigurasi), JANGAN pakai "tool". Tuliskan perintahnya di "recommendations". Perintah itu dijalankan HANYA setelah user menyetujui.
- Jangan usulkan perintah merusak (reset, reboot, remove, hapus user/file/script). Jika tidak ada perubahan, kosongkan array "recommendations".

Balas HANYA dengan JSON valid, tanpa markdown, dengan skema:
{
  "reply": "penjelasan bahasa manusia (boleh multi-baris, tanpa JSON/kode)",
  "tool": { "path": "/ip/hotspot/user/print", "params": ["?profile=2.000"] },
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
Catatan: isi "tool" HANYA jika butuh mengambil data dulu (kosongkan "reply" saat itu). Saat menjawab final, hilangkan "tool".

Aturan perintah: gunakan konvensi API node-routeros, parameter diawali '=' (contoh "=.id=ether1", "=disabled=no"). Maksimal ${MAX_ACTIONS} rekomendasi.
Path HARUS lengkap termasuk aksinya, contoh: "/ip/hotspot/user/print", "/interface/set", "/ip/firewall/filter/add". JANGAN menulis path tanpa aksi seperti "/ip/hotspot/user".

DATA ROUTER (SAMPEL):
${contextText}`;
  }

  /**
   * Chat interaktif dengan AI, memakai konteks router read-only.
   * Pesan disimpan dalam session (mirip opencode) agar riwayat bisa dibuka lagi.
   */
  static async chat(mikrotikId, message, history = [], sessionId = null, userId = null) {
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

    // Siapkan / temukan session
    let session = null;
    let dbHistory = [];
    try {
      if (sessionId) {
        session = await MikrotikAssistantSessionService.findOwned(sessionId, userId);
        if (!session) {
          return { success: false, message: "Sesi tidak ditemukan" };
        }
        dbHistory = await MikrotikAssistantSessionService.getHistory(session.id, 10);
      } else {
        session = await MikrotikAssistantSessionService.create(
          mikrotikId,
          userId,
          MikrotikAssistantSessionService.buildTitle(message),
        );
      }
    } catch (error) {
      console.error("Mikrotik assistant session error:", error);
      return { success: false, message: "Gagal menyiapkan sesi percakapan" };
    }

    // Cek saldo / kuota gratis sebelum memproses
    try {
      const billing = await AiBillingService.checkBalance(userId);
      if (!billing.allowed) {
        return {
          success: false,
          insufficientBalance: true,
          sessionId: session.id,
          message: "Saldo AI Assistant habis. Silakan topup saldo terlebih dahulu.",
          balance: billing.balance,
        };
      }
    } catch (error) {
      console.error("Mikrotik assistant billing check error:", error);
    }

    // Simpan pesan user lebih dulu agar tercatat di riwayat
    try {
      await MikrotikAssistantSessionService.addMessage(session.id, "user", String(message));
    } catch (error) {
      console.error("Mikrotik assistant save user message error:", error);
    }

    let client = null;
    try {
      client = MikrotikAssistantService.createClient(config);
      await client.connect();

      const context = await MikrotikAssistantService.gatherContext(client);
      const contextText = MikrotikAssistantService.buildContextText(context, config.name);
      const systemPrompt = MikrotikAssistantService.buildChatSystemPrompt(contextText, config.name);

      const sourceHistory = dbHistory.length
        ? dbHistory
        : Array.isArray(history)
          ? history
          : [];

      const safeHistory = sourceHistory
        .slice(-10)
        .filter((m) => m && m.content)
        .map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: String(m.content),
        }));

      const chatMessages = [
        { role: "system", content: systemPrompt },
        ...safeHistory,
        { role: "user", content: String(message) },
      ];

      let data = null;
      const toolResults = [];
      let totalUsage = AiBillingService.emptyUsage();
      const MAX_TOOL_STEPS = 3;

      for (let step = 0; step < MAX_TOOL_STEPS; step++) {
        let parsed;
        try {
          const res = await OpencodeAiService.chatJson(chatMessages, {
            maxTokens: 8000,
            temperature: 0.3,
          });
          parsed = res.data;
          totalUsage = AiBillingService.sumUsage(
            totalUsage,
            AiBillingService.extractUsage(res.raw),
          );
        } catch (jsonError) {
          // Fallback: jika AI tidak mengembalikan JSON valid, pakai teks mentahnya sebagai balasan.
          console.warn("Mikrotik assistant JSON parse failed, fallback ke teks:", jsonError.message);
          const fallback = await OpencodeAiService.chat(chatMessages, {
            maxTokens: 8000,
            temperature: 0.3,
          });
          totalUsage = AiBillingService.sumUsage(
            totalUsage,
            AiBillingService.extractUsage(fallback.raw),
          );
          data = { reply: fallback.text, recommendations: [] };
          break;
        }

        const tool = parsed?.tool;
        const toolValidation = tool?.path
          ? MikrotikAssistantService.validateAction({ path: tool.path, params: tool.params })
          : { allowed: false };
        const isAutoTool =
          toolValidation.allowed && MikrotikAssistantService.isAutoExecutableTool(tool?.path);

        if (isAutoTool) {
          const isWrite = !MikrotikAssistantService.isReadOnlyPath(tool.path);
          try {
            const output = await client.write(tool.path, tool.params || []);
            const rows = Array.isArray(output) ? output.slice(0, 50) : output;
            const total = Array.isArray(output) ? output.length : undefined;

            toolResults.push({
              title: `${isWrite ? "Perubahan" : "Data"}: ${tool.path}`,
              path: tool.path,
              params: tool.params || [],
              success: true,
              message: isWrite ? "Perintah dijalankan di router" : "Data dibaca dari router",
              data: rows,
              total,
            });

            chatMessages.push({ role: "assistant", content: JSON.stringify(parsed) });
            chatMessages.push({
              role: "user",
              content: isWrite
                ? `BERHASIL menjalankan ${tool.path}${(tool.params || []).length ? " " + tool.params.join(" ") : ""}.\n\nLanjutkan sekarang: susun "reply" final ke user dan jelaskan perubahan yang sudah dilakukan.`
                : `HASIL ${tool.path}${(tool.params || []).length ? " " + tool.params.join(" ") : ""}: total ${total ?? (Array.isArray(rows) ? rows.length : 0)} baris.\nData: ${JSON.stringify(rows)}\n\nLanjutkan sekarang: susun "reply" final untuk user. Jika user minta sejumlah data tertentu, tampilkan HANYA sejumlah itu.`,
            });
            continue;
          } catch (execError) {
            chatMessages.push({ role: "assistant", content: JSON.stringify(parsed) });
            chatMessages.push({
              role: "user",
              content: `GAGAL menjalankan ${tool.path}: ${execError?.toString?.() || "error"}. Jelaskan ke user dan tawarkan alternatif.`,
            });
            continue;
          }
        }

        data = parsed;
        break;
      }

      if (!data) {
        data = {
          reply: "Maaf, saya tidak dapat menyelesaikan permintaan saat ini.",
          recommendations: [],
        };
      }

      const aiConfig = OpencodeAiService.getConfig();
      const recommendations = MikrotikAssistantService.normalizeRecommendations(data?.recommendations);
      const meta = {
        model: aiConfig.model,
        generatedAt: new Date().toISOString(),
        toolResults,
      };

      const reply = MikrotikAssistantService.sanitizeReply(data?.reply || "");

      let assistantMessage = null;
      try {
        assistantMessage = await MikrotikAssistantSessionService.addMessage(
          session.id,
          "assistant",
          reply,
          recommendations,
          meta,
        );
        await MikrotikAssistantSessionService.touch(session.id);
      } catch (error) {
        console.error("Mikrotik assistant save assistant message error:", error);
      }

      // Potong saldo & catat pemakaian
      let billingResult = null;
      try {
        billingResult = await AiBillingService.charge(userId, totalUsage, {
          model: aiConfig.model,
          vendorMikrotikId: mikrotikId,
          sessionId: session.id,
          messageId: assistantMessage?.id ?? null,
        });
      } catch (error) {
        console.error("Mikrotik assistant billing charge error:", error);
      }

      return {
        success: true,
        sessionId: session.id,
        sessionTitle: session.title,
        messageId: assistantMessage?.id ?? null,
        reply,
        recommendations,
        toolResults,
        meta,
        usage: totalUsage,
        costIdr: billingResult?.costIdr ?? 0,
        isFree: billingResult?.isFree ?? false,
        balanceAfter: billingResult?.balanceAfter ?? null,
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
   * Minta AI menjelaskan hasil eksekusi perintah (output mentah) ke bahasa manusia.
   */
  static async interpretResults(actions, results, billingMeta = null) {
    if (!OpencodeAiService.isConfigured()) return { explanation: null, usage: null };
    if (!Array.isArray(results) || results.length === 0) return { explanation: null, usage: null };

    const lines = results
      .map((r, i) => {
        const cmd = `${r.path} ${(r.params || []).join(" ")}`.trim();
        if (!r.success) {
          return `${i + 1}) ${cmd}\n   STATUS: GAGAL - ${r.message}`;
        }
        const data = Array.isArray(r.data) ? r.data : [];
        const sample = data.slice(0, 30);
        const total = r.total ?? data.length;
        if (!data.length) {
          return `${i + 1}) ${cmd}\n   STATUS: Berhasil (tidak ada data yang dikembalikan)`;
        }
        return `${i + 1}) ${cmd}\n   STATUS: Berhasil\n   Total baris: ${total} (ditampilkan ${data.length})\n   Data: ${JSON.stringify(sample)}`;
      })
      .join("\n\n");

    const systemPrompt = `Anda adalah "Mikrotik Assistant". Perintah RouterOS berikut sudah dijalankan oleh user.
Jelaskan HASILNYA kepada user dalam Bahasa Indonesia yang ringkas, jelas, dan rapi.
- Fokus pada informasi yang diminta user (mis. daftar user, status, konfigurasi).
- Jika datanya banyak, rangkum: sebutkan total dan tampilkan beberapa contoh penting, jangan dump semua.
- Jika berupa tabel/daftar, gunakan poin atau kalimat yang mudah dibaca.
- Jangan menampilkan JSON mentah.
- Jika ada perintah yang gagal, sebutkan dengan jelas.`;

    const userPrompt = `HASIL EKSEKUSI PERINTAH:\n\n${lines}`;

    const { text, raw } = await OpencodeAiService.chat(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      { maxTokens: 2000, temperature: 0.3 },
    );

    const usage = AiBillingService.extractUsage(raw);

    // Potong saldo untuk proses interpretasi (jika ada user)
    if (billingMeta?.userId) {
      try {
        await AiBillingService.charge(billingMeta.userId, usage, {
          model: OpencodeAiService.getConfig().model,
          vendorMikrotikId: billingMeta.vendorMikrotikId ?? null,
          sessionId: billingMeta.sessionId ?? null,
          messageId: billingMeta.messageId ?? null,
        });
      } catch (error) {
        console.error("Interpret billing error:", error);
      }
    }

    return { explanation: text?.trim() || null, usage };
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
          const output = await client.write(action.path, action.params || []);
          const data = Array.isArray(output)
            ? output.slice(0, 50)
            : output && typeof output === "object"
              ? output
              : undefined;
          const total = Array.isArray(output) ? output.length : undefined;

          results.push({
            title: action?.title || action.path,
            path: action.path,
            params: action.params || [],
            success: true,
            message: "Berhasil dijalankan",
            data,
            total,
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
