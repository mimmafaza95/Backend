import axios from "axios";
import CompanyInformation from "../models/CompanyInformation.js";
import WhatsappModule from "../models/WhatsappModule.js";
import VendorBilling from "../models/VendorBilling.js";

const APICO_BASE = "https://chat.api.co.id/api/v1/public";

class ApicoTemplateService {

  static async getPhoneNumberId(device) {
    try {
      const response = await axios.get(`${APICO_BASE}/phone-numbers`, {
        headers: { Authorization: `Bearer ${device.token}` },
        timeout: 15000,
      });
      if (response.data?.success && response.data.data?.length > 0) {
        const primary = response.data.data.find(p => p.is_primary) || response.data.data[0];
        return { recordId: primary.id, phoneNumberId: primary.phone_number_id, wabaId: primary.waba_id };
      }
    } catch (e) {
      console.log("[ApicoTemplate] Gagal get phone-number:", e.message);
    }
    return null;
  }

  static sanitizeForTemplate(text) {
    // Hapus emoji
    const emojiRegex = /(\u00a9|\u00ae|[\u2000-\u3300]|\ud83c[\ud000-\udfff]|\ud83d[\ud000-\udfff]|\ud83e[\ud000-\udfff]|\u2728|\u2b50|\ud83c\udf1f|\ud83d\ude0a|\ud83d\ude42|\ud83d\ude4f)/g;
    let clean = text.replace(emojiRegex, "");

    // Hapus markdown bold **text** → text
    clean = clean.replace(/\*\*(.+?)\*\*/g, "$1");

    // Hapus markdown italic *text* → text (hindari salah hapus bullet/number)
    clean = clean.replace(/(?<!\d)\*(?!\d)(.+?)\*(?!\d)/g, "$1");

    // Hapus markdown _text_ 
    clean = clean.replace(/_(.+?)_/g, "$1");

    // Hapus multiple baris kosong berurutan (max 1)
    clean = clean.replace(/\n{3,}/g, "\n\n");

    // Hapus leading/trailing whitespace tiap baris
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
    // Meta: variable tidak boleh di awal template
    if (/^\{\{\d+\}\}/.test(cleaned)) {
      cleaned = "Halo " + cleaned;
    }
    // Meta: variable tidak boleh di akhir template (dengan atau tanpa tanda baca)
    if (/\{\{\d+\}\}[.,!?\s]*$/.test(cleaned)) {
      cleaned = cleaned.replace(/[.,!?\s]*$/, "") + ", terima kasih.";
    }
    return cleaned;
  }

  static async createOrGetTemplate(device, templateName, messageTemplate) {
    const sanitized = this.sanitizeForTemplate(messageTemplate);
    const varOrder = this.parseVariables(sanitized);
    const body = this.ensureNoLeadingTrailingVars(this.buildTemplateBody(sanitized, varOrder));

    const payload = {
      template_name: templateName,
      category: "UTILITY",
      language: "id",
      body,
      variables: varOrder.length > 0 ? varOrder.map((_, i) => `Contoh {{${i + 1}}}`) : ["Isi pesan"],
    };

    try {
      const response = await axios.post(`${APICO_BASE}/templates`, payload, {
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${device.token}` },
        timeout: 30000,
      });
      return { success: true, data: response.data, varOrder, isNew: true };
    } catch (error) {
      if (error.response?.status === 409) {
        return { success: true, alreadyExists: true, varOrder, isNew: false };
      }
      throw error;
    }
  }

  static async deleteTemplate(device, templateName) {
    try {
      // List templates to find ID
      const listResp = await axios.get(`${APICO_BASE}/templates`, {
        headers: { Authorization: `Bearer ${device.token}` },
        timeout: 10000,
      });
      const existing = (listResp.data?.data || []).find(t => t.template_name === templateName);
      if (existing?.id) {
        await axios.delete(`${APICO_BASE}/templates/${existing.id}`, {
          headers: { Authorization: `Bearer ${device.token}` },
          timeout: 10000,
        });
      }
      return { success: true };
    } catch (e) {
      return { success: false, message: e.message };
    }
  }

  static async submitTemplate(device, templateId) {
    const response = await axios.post(
      `${APICO_BASE}/templates/${templateId}/submit`, {},
      { headers: { Authorization: `Bearer ${device.token}` }, timeout: 30000 },
    );
    return response.data;
  }

  static async checkExistingTemplates(deviceId) {
    try {
      const device = await WhatsappModule.findByPk(deviceId);
      if (!device || device.deviceType !== "apico") return { names: [], templates: [] };

      const company = await CompanyInformation.findOne({ where: { userId: device.userId } });
      const code = (company?.vendorCode || "").toLowerCase().replace(/[^a-z0-9_]/g, "_");
      if (!code) return { names: [], templates: [] };

      const suffixes = ["billing", "due_date", "isolir", "success"];
      const expectedPrefixes = suffixes.map(s => `${s}_${code}`);

      const resp = await axios.get(`${APICO_BASE}/templates`, {
        headers: { Authorization: `Bearer ${device.token}` },
        timeout: 10000,
      });
      const allTemplates = resp.data?.data || [];
      const matched = allTemplates.filter(t => expectedPrefixes.some(p => t.template_name === p || t.template_name.startsWith(p + "_v")));
      return {
        names: matched.filter(t => t.status !== "REJECTED").map(t => t.template_name),
        templates: matched,
      };
    } catch (e) {
      return { names: [], templates: [] };
    }
  }

  static compareWithApico(apicoBody, dbMessage) {
    // Generate template body dari DB message (tanpa ensureNoLeadingTrailingVars)
    const sanitized = this.sanitizeForTemplate(dbMessage || "");
    const varOrder = this.parseVariables(sanitized);
    const generatedBody = this.buildTemplateBody(sanitized, varOrder);
    // Bandingkan: generated vs apico (whitespace normalized)
    const normalize = (s) => s.replace(/\s+/g, " ").trim();
    return normalize(generatedBody) === normalize(apicoBody);
  }

  static async registerAllTemplates(deviceId, templates, customNames = {}) {
    try {
      const device = await WhatsappModule.findOne({
        where: { id: deviceId, deviceType: "apico" },
      });
      if (!device) return { success: false, message: "Device apico tidak ditemukan" };

      const company = await CompanyInformation.findOne({ where: { userId: device.userId } });
      const vendorCode = company?.vendorCode || "vendor";
      const code = vendorCode.toLowerCase().replace(/[^a-z0-9_]/g, "_");

      const typeMap = {
        billing: { field: "messageWhatsapp", customField: "tplBilling", suffix: "billing" },
        duedate: { field: "messageWhatsappDueDate", customField: "tplDueDate", suffix: "due_date" },
        isolir: { field: "messageWhatsappIsolir", customField: "tplIsolir", suffix: "isolir" },
        success: { field: "messageWhatsappSuccess", customField: "tplSuccess", suffix: "success" },
      };

      // Cek status template yang sudah ada di Apico
      const templateNames = [];
      const rejectedTemplates = [];
      let existingTemplates = [];
      try {
        const listResp = await axios.get(`${APICO_BASE}/templates`, {
          headers: { Authorization: `Bearer ${device.token}` },
          timeout: 10000,
        });
        existingTemplates = listResp.data?.data || [];
      } catch (e) { /* ignore */ }

      for (const [type, cfg] of Object.entries(typeMap)) {
        const msg = templates[cfg.field];
        if (!msg) {
          templateNames.push("");
          continue;
        }

        const customName = customNames?.[cfg.customField];
        const baseName = customName || `${cfg.suffix}_${code}`;
        let templateName = baseName;

        // Cek apakah sudah ada template APPROVED dengan nama ini → skip, jangan diubah
        const approvedExisting = existingTemplates.find(
          t => t.template_name === baseName && t.status === "APPROVED"
        );
        if (approvedExisting) {
          console.log(`[ApicoTemplate] Template "${baseName}" sudah APPROVED, skip`);
          templateName = baseName;
          templateNames.push(templateName);
          continue;
        }

        // Cek apakah ada template PENDING → skip juga (sedang review)
        const pendingExisting = existingTemplates.find(
          t => t.template_name === baseName && t.status === "PENDING"
        );
        if (pendingExisting) {
          console.log(`[ApicoTemplate] Template "${baseName}" sedang PENDING, skip`);
          templateName = baseName;
          templateNames.push(templateName);
          continue;
        }

        // Template belum ada atau REJECTED → register baru dengan version suffix
        let version = 0;
        while (true) {
          const candidate = version === 0 ? baseName : `${baseName}_v${version}`;
          const existing = existingTemplates.find(t => t.template_name === candidate);
          if (existing && (existing.status === "APPROVED" || existing.status === "PENDING")) {
            templateName = candidate;
            break;
          }
          // Coba buat
          const result = await this.createOrGetTemplate(device, candidate, msg);
          if (result.success) {
            templateName = candidate;
            if (result.data?.id) {
              try {
                await this.submitTemplate(device, result.data.id);
                console.log(`[ApicoTemplate] Template "${candidate}" submitted for approval`);
              } catch (e) {
                console.log(`[ApicoTemplate] Submit ${candidate} error:`, e.message);
              }
            } else if (result.alreadyExists) {
              // Template REJECTED, coba submit ulang dengan ID yang ada
              const existingTpl = existingTemplates.find(t => t.template_name === candidate);
              if (existingTpl?.id) {
                try {
                  await this.submitTemplate(device, existingTpl.id);
                  console.log(`[ApicoTemplate] Template "${candidate}" re-submitted for review`);
                } catch (e) {
                  console.log(`[ApicoTemplate] Submit ${candidate} error:`, e.message);
                }
              }
            }
            break;
          }
          // Gagal (409 Conflict atau error lain), coba versi berikutnya
          version++;
          if (version > 5) {
            rejectedTemplates.push(candidate);
            break;
          }
        }
        templateNames.push(templateName);
      }

      // Simpan template names sebagai pipe-delimited
      const wabaValue = templateNames.join("|");
      if (device.wabaId !== wabaValue) {
        await device.update({ wabaId: wabaValue });
      }

      // Tulis balik nama template sebenarnya ke VendorBilling
      // urutan templateNames: [billing, duedate, isolir, success]
      const billingFields = ["tplBilling", "tplDueDate", "tplIsolir", "tplSuccess"];
      const billingUpdate = {};
      for (let i = 0; i < billingFields.length; i++) {
        const registeredName = templateNames[i];
        const userCustomName = customNames?.[billingFields[i]];
        if (registeredName) {
          // Update jika: (1) user tidak set custom name, ATAU (2) nama registrasi berbeda dari custom name (karena forced version suffix)
          if (!userCustomName || registeredName !== userCustomName) {
            billingUpdate[billingFields[i]] = registeredName;
          }
        }
      }
      if (Object.keys(billingUpdate).length > 0) {
        await VendorBilling.update(billingUpdate, { where: { userId: device.userId } });
      }

      if (rejectedTemplates.length > 0) {
        return {
          success: true,
          warning: true,
          message: `Template ${rejectedTemplates.join(", ")} sudah ada dan berstatus REJECTED. Hapus template tersebut dari dashboard Api.co.id terlebih dahulu, lalu simpan kembali.`,
          rejectedTemplates,
        };
      }

      return { success: true, message: "Semua template berhasil didaftarkan" };
    } catch (error) {
      console.error("[ApicoTemplate] registerAllTemplates error:", error);
      return { success: false, message: error.message };
    }
  }
}

export default ApicoTemplateService;
