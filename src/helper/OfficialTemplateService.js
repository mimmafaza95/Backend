import axios from "axios";
import { Op } from "sequelize";
import CompanyInformation from "../models/CompanyInformation.js";
import WhatsappModule from "../models/WhatsappModule.js";
import VendorBilling from "../models/VendorBilling.js";

const META_GRAPH_URL = "https://graph.facebook.com/v22.0";

class OfficialTemplateService {

  static sanitizeForTemplate(text) {
    const emojiRegex = /(\u00a9|\u00ae|[\u2000-\u3300]|\ud83c[\ud000-\udfff]|\ud83d[\ud000-\udfff]|\ud83e[\ud000-\udfff]|\u2728|\u2b50|\ud83c\udf1f|\ud83d\ude0a|\ud83d\ude42|\ud83d\ude4f)/g;
    let clean = text.replace(emojiRegex, "");
    clean = clean.replace(/\*\*(.+?)\*\*/g, "$1");
    clean = clean.replace(/(?<!\d)\*(?!\d)(.+?)\*(?!\d)/g, "$1");
    clean = clean.replace(/_(.+?)_/g, "$1");
    clean = clean.replace(/\n{3,}/g, "\n\n");
    clean = clean.split("\n").map(l => l.trim()).join("\n");
    return clean.trim();
  }

  static parseVariables(messageTemplate) {
    const varRegex = /\[([^\]]+)\]/g;
    const varOrder = [];
    const varSet = new Set();
    let m;
    while ((m = varRegex.exec(messageTemplate)) !== null) {
      const key = m[1].trim().toLowerCase();
      if (!varSet.has(key)) {
        varSet.add(key);
        varOrder.push(key);
      }
    }
    return varOrder;
  }

  static buildTemplateBody(messageTemplate, varOrder) {
    let body = messageTemplate;
    for (let i = 0; i < varOrder.length; i++) {
      const escaped = varOrder[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      body = body.replace(new RegExp(`\\[${escaped}\\]`, 'gi'), `{{${i + 1}}}`);
    }
    return body;
  }

  static ensureNoLeadingTrailingVars(body) {
    let cleaned = body.trim();
    if (/^\{\{\d+\}\}/.test(cleaned)) {
      cleaned = "Halo " + cleaned;
    }
    if (/\{\{\d+\}\}[.,!?\s]*$/.test(cleaned)) {
      cleaned = cleaned.replace(/[.,!?\s]*$/, "") + ", terima kasih.";
    }
    return cleaned;
  }

  static getAccessToken() {
    return process.env.ACCESS_TOKEN_WA;
  }

  static getWabaId() {
    return process.env.WABA_ID;
  }

  // Device official memakai kredensial Meta milik vendor sendiri (token & WABA di device).
  // Device waba_official memakai kredensial Meta bersama (env).
  static resolveCredentials(device) {
    if (device.deviceType === "waba_official") {
      return {
        accessToken: device.token,
        wabaId: device.wabaId,
        persistNamesInWabaId: false,
      };
    }
    return {
      accessToken: this.getAccessToken(),
      wabaId: this.getWabaId(),
      persistNamesInWabaId: true,
    };
  }

  static async findDevice(deviceId) {
    return WhatsappModule.findOne({
      where: {
        id: deviceId,
        deviceType: { [Op.in]: ["waba_official", "waba_official"] },
      },
    });
  }

  static extractTemplateBody(metaTemplate) {
    try {
      const bodyComponent = metaTemplate.components?.find(c => c.type === "BODY");
      return bodyComponent?.text || null;
    } catch (e) {
      return null;
    }
  }

  static buildCurrentBody(messageTemplate) {
    const sanitized = this.sanitizeForTemplate(messageTemplate);
    const varOrder = this.parseVariables(sanitized);
    return this.ensureNoLeadingTrailingVars(this.buildTemplateBody(sanitized, varOrder));
  }

  static compareContent(metaBody, currentBody) {
    const normalize = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
    return normalize(metaBody) === normalize(currentBody);
  }

  static async registerAllTemplates(deviceId, templates, customNames = {}) {
    try {
      console.log("[OfficialTemplate] === V2 REGISTER START ===");
      console.log("[OfficialTemplate] customNames:", JSON.stringify(customNames));
      const device = await this.findDevice(deviceId);
      if (!device) return { success: false, message: "Device official/waba_official tidak ditemukan" };

      const { accessToken, wabaId, persistNamesInWabaId } = this.resolveCredentials(device);
      if (!accessToken || !wabaId) {
        return {
          success: false,
          message:
            device.deviceType === "waba_official"
              ? "Token atau WABA ID device official kosong"
              : "ACCESS_TOKEN_WA atau WABA_ID tidak terkonfigurasi di server",
        };
      }

      const company = await CompanyInformation.findOne({ where: { userId: device.userId } });
      const vendorCode = company?.vendorCode || "vendor";
      const code = vendorCode.toLowerCase().replace(/[^a-z0-9_]/g, "_");

      const typeMap = {
        billing: { field: "messageWhatsapp", customField: "tplBilling", suffix: "billing" },
        duedate: { field: "messageWhatsappDueDate", customField: "tplDueDate", suffix: "due_date" },
        isolir: { field: "messageWhatsappIsolir", customField: "tplIsolir", suffix: "isolir" },
        success: { field: "messageWhatsappSuccess", customField: "tplSuccess", suffix: "success" },
      };

      let existingTemplates = [];
      try {
        const listResp = await axios.get(`${META_GRAPH_URL}/${wabaId}/message_templates`, {
          params: { access_token: accessToken, limit: 1000 },
          timeout: 15000,
        });
        existingTemplates = listResp.data?.data || [];
        console.log(`[OfficialTemplate] Meta templates: ${existingTemplates.map(t => `${t.name}(${t.status})`).join(', ')}`);
      } catch (e) {
        console.error(`[OfficialTemplate] Gagal fetch templates dari Meta:`, e.message);
      }

      if (existingTemplates.length === 0) {
        return { success: false, message: "Gagal mengambil data template dari Meta. Periksa ACCESS_TOKEN_WA dan WABA_ID." };
      }

      const templateNames = [];
      const rejectedTemplates = [];

      for (const [type, cfg] of Object.entries(typeMap)) {
        const msg = templates[cfg.field];
        if (!msg) {
          templateNames.push("");
          continue;
        }

        const customName = customNames?.[cfg.customField];
        const searchName = customName || `${cfg.suffix}_${code}`;
        console.log(`[OfficialTemplate] Processing "${type}": searchName="${searchName}"`);

        // Cari template yang statusnya APPROVED atau PENDING → skip
        const found = existingTemplates.find(t => {
          if (t.status !== "APPROVED" && t.status !== "PENDING") return false;
          return t.name === searchName || t.name === cfg.suffix;
        });
        if (found) {
          console.log(`[OfficialTemplate] Template "${found.name}" ${found.status}, skip`);
          templateNames.push(found.name);
          continue;
        }

        // 3. Belum ada / REJECTED → register baru dengan vendorCode
        // Pakai nama dari user, atau auto-generate kalau kosong
        let baseName;
        if (customName) {
          baseName = customName.endsWith(`_${code}`) ? customName : `${customName}_${code}`;
        } else {
          baseName = `${cfg.suffix}_${code}`;
        }
        let templateName = baseName;
        let version = 0;
        let registered = false;
        while (version <= 5 && !registered) {
          const candidate = version === 0 ? baseName : `${baseName}_v${version}`;

          const result = await this.createTemplate(accessToken, wabaId, candidate, msg);
          if (result.success) {
            console.log(`[OfficialTemplate] Template "${candidate}" berhasil didaftarkan`);
            templateName = candidate;
            registered = true;
            break;
          }
          if (result.alreadyExists) {
            // Template sudah ada di Meta (APPROVED/PENDING/REJECTED)
            console.log(`[OfficialTemplate] "${candidate}" sudah ada di Meta`);
            rejectedTemplates.push({ name: candidate, reason: "Sudah ada di Meta (hapus dulu di Business Suite)" });
            break;
          }
          // Error lain (body invalid, http error, dsb) — jangan buat versi berikutnya
          console.log(`[OfficialTemplate] "${candidate}" gagal: ${result.message || 'unknown'}`);
          rejectedTemplates.push({ name: candidate, reason: result.message || result.metaMessage || 'Unknown error' });
          break;
        }
        if (!registered) {
          // Sudah ditangani rejectedTemplates.push di atas
        }
        templateNames.push(templateName);
      }

      const wabaValue = templateNames.join("|");
      if (persistNamesInWabaId && device.wabaId !== wabaValue) {
        await device.update({ wabaId: wabaValue });
      }

      const billingFields = ["tplBilling", "tplDueDate", "tplIsolir", "tplSuccess"];
      const billingUpdate = {};
      for (let i = 0; i < billingFields.length; i++) {
        const registeredName = templateNames[i];
        const userCustomName = customNames?.[billingFields[i]];
        if (registeredName) {
          if (!userCustomName || registeredName !== userCustomName) {
            billingUpdate[billingFields[i]] = registeredName;
          }
        }
      }
      if (Object.keys(billingUpdate).length > 0) {
        await VendorBilling.update(billingUpdate, { where: { userId: device.userId } });
      }

      if (rejectedTemplates.length > 0) {
        const details = rejectedTemplates.map(r => typeof r === 'string' ? r : `${r.name}: ${r.reason}`).join(", ");
        return {
          success: true,
          warning: true,
          message: `Template gagal didaftarkan: ${details}`,
          rejectedTemplates,
        };
      }

      return { success: true, message: "Semua template berhasil didaftarkan ke Meta" };
    } catch (error) {
      console.error("[OfficialTemplate] registerAllTemplates error:", error);
      return { success: false, message: error.message };
    }
  }

  static getSampleValue(varName) {
    varName = varName.toLowerCase().trim();
    if (varName.includes("nama") || varName.includes("pelanggan")) return "Faisal";
    if (varName.includes("total") || varName.includes("harga") || varName.includes("biaya") || varName.includes("jumlah")) return "100.000";
    if (varName.includes("tanggal") || varName.includes("tgl") || varName.includes("date") || varName.includes("diterbitkan")) return "01/01/2025";
    if (varName.includes("jatuh_tempo") || varName.includes("jatuh tempo") || varName.includes("deadline")) return "30/01/2025";
    if (varName.includes("link") || varName.includes("url") || varName.includes("payment_link")) return "https://bayar.billing.mybridge.co.id";
    if (varName.includes("company") || varName.includes("perusahaan")) return "ISP";
    if (varName.includes("invoice") || varName.includes("kode") || varName.includes("order") || varName.includes("id")) return "INV-2025-001";
    if (varName.includes("email")) return "contoh@email.com";
    if (varName.includes("telepon") || varName.includes("telp") || varName.includes("no_hp") || varName.includes("whatsapp")) return "08123456789";
    if (varName.includes("alamat")) return "Jl. Contoh No. 123";
    return "Contoh";
  }

  static async createTemplate(accessToken, wabaId, templateName, messageTemplate) {
    const sanitized = this.sanitizeForTemplate(messageTemplate);
    const varOrder = this.parseVariables(sanitized);
    const body = this.ensureNoLeadingTrailingVars(this.buildTemplateBody(sanitized, varOrder));

    // Sample values berdasarkan nama variable
    const samples = varOrder.map(v => this.getSampleValue(v));

    try {
      const response = await axios.post(
        `${META_GRAPH_URL}/${wabaId}/message_templates`,
        {
          name: templateName,
          category: "UTILITY",
          language: "id",
          components: [
            {
              type: "BODY",
              text: body,
              ...(samples.length > 0 && {
                example: {
                  body_text: [samples],
                },
              }),
            },
          ],
        },
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          timeout: 30000,
        }
      );
      return { success: true, data: response.data };
    } catch (error) {
      const errData = error.response?.data?.error;
      if (errData?.error_subcode === 2388024) {
        return { success: true, alreadyExists: true };
      }
      if (errData?.message?.includes("already exists")) {
        return { success: true, alreadyExists: true };
      }
      const metaMsg = errData?.error_user_msg || errData?.message || error.message;
      console.error(`[OfficialTemplate] Create "${templateName}" failed:`, metaMsg);
      return { success: false, message: metaMsg };
    }
  }

  static async getApprovedTemplates(deviceId) {
    try {
      const device = await this.findDevice(deviceId);
      if (!device) return [];

      const { accessToken, wabaId } = this.resolveCredentials(device);
      if (!accessToken || !wabaId) return [];

      const response = await axios.get(`${META_GRAPH_URL}/${wabaId}/message_templates`, {
        params: { access_token: accessToken, limit: 1000 },
        timeout: 15000,
      });

      return (response.data?.data || [])
        .filter(t => t.status === "APPROVED")
        .map(t => ({
          name: t.name,
          status: t.status,
          language: t.language,
          category: t.category,
          components: t.components || [],
        }));
    } catch (error) {
      console.error("[OfficialTemplate] getApprovedTemplates error:", error.message);
      return [];
    }
  }

  static async checkTemplates(deviceId) {
    try {
      const device = await this.findDevice(deviceId);
      if (!device) return { templates: [] };

      const { accessToken, wabaId } = this.resolveCredentials(device);
      if (!accessToken || !wabaId) return { templates: [] };

      const billing = await VendorBilling.findOne({ where: { userId: device.userId } });
      const customNamesArr = [
        billing?.tplBilling,
        billing?.tplDueDate,
        billing?.tplIsolir,
        billing?.tplSuccess,
      ];
      const customNames = customNamesArr.filter(Boolean);

      const company = await CompanyInformation.findOne({ where: { userId: device.userId } });
      const code = (company?.vendorCode || "").toLowerCase().replace(/[^a-z0-9_]/g, "_");

      const suffixes = ["billing", "due_date", "isolir", "success"];
      // Hanya masukkan autoName kalau user tidak punya customName untuk tipe itu
      const autoNames = suffixes
        .filter((s, i) => !customNamesArr[i])
        .map(s => `${s}_${code}`);
      const allExpected = [...autoNames, ...customNames];

      const response = await axios.get(`${META_GRAPH_URL}/${wabaId}/message_templates`, {
        params: { access_token: accessToken, limit: 1000 },
        timeout: 15000,
      });

      const allTemplates = response.data?.data || [];
      const matched = allTemplates.filter(t =>
        allExpected.some(p => t.name === p || (p && t.name.startsWith(p + "_v"))) ||
        suffixes.some(s => t.name === s) // fallback: match tanpa vendorCode
      );

      return {
        templates: matched.map(t => ({
          name: t.name,
          status: t.status,
          rejectionReason: t.rejection_reason || null,
        })),
      };
    } catch (error) {
      console.error("[OfficialTemplate] checkTemplates error:", error.message);
      return { templates: [] };
    }
  }
}

export default OfficialTemplateService;
