import axios from "axios";
import CompanyInformation from "../models/CompanyInformation.js";
import WhatsappModule from "../models/WhatsappModule.js";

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

  static async createTemplate(device, templateName, vendorCode) {
    const sanitizedCode = (vendorCode || "vendor")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "_");

    const templateBody = [
      "Halo {{1}}, berikut informasi billing internet Anda.",
      "Total tagihan: {{2}}",
      "Jatuh tempo: {{3}}",
      "Hubungi kami jika ada pertanyaan.",
    ].join("\n");

    const body = {
      template_name: templateName || `billing_${sanitizedCode}`,
      category: "UTILITY",
      language: "id",
      body: templateBody,
      variables: ["Nama Pelanggan", "Rp150.000", "15 Juli 2026"],
    };

    try {
      const response = await axios.post(`${APICO_BASE}/templates`, body, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${device.token}`,
        },
        timeout: 30000,
      });
      return response.data;
    } catch (error) {
      if (error.response?.status === 409) {
        console.log(`[ApicoTemplate] Template "${body.template_name}" sudah ada, treat as success`);
        return { success: true, alreadyExists: true, message: "Template sudah ada" };
      }
      throw error;
    }
  }

  static async submitTemplate(device, templateId) {
    const response = await axios.post(
      `${APICO_BASE}/templates/${templateId}/submit`,
      {},
      {
        headers: { Authorization: `Bearer ${device.token}` },
        timeout: 30000,
      },
    );
    return response.data;
  }

  static async registerBillingTemplate(deviceId) {
    try {
      const device = await WhatsappModule.findOne({
        where: { id: deviceId, deviceType: "apico" },
      });

      if (!device) {
        return { success: false, message: "Device apico tidak ditemukan" };
      }

      const company = await CompanyInformation.findOne({
        where: { userId: device.userId },
      });

      const vendorCode = company?.vendorCode || "vendor";
      const sanitizedCode = vendorCode.toLowerCase().replace(/[^a-z0-9_]/g, "_");
      const templateName = `billing_${sanitizedCode}`;

      const createResult = await this.createTemplate(device, templateName, vendorCode);

      if (!createResult.success) {
        return {
          success: false,
          message: createResult.message || "Gagal membuat template di api.co.id",
          detail: createResult,
        };
      }

      // Template already exists — skip submit
      if (createResult.alreadyExists) {
        return {
          success: true,
          message: "Template sudah terdaftar di api.co.id",
          templateName,
          alreadyExists: true,
        };
      }

      const templateId = createResult.data?.id;
      if (!templateId) {
        return {
          success: false,
          message: "Template dibuat tapi tidak mendapat ID",
          detail: createResult,
        };
      }

      // Submit to Meta
      let submitResult = null;
      try {
        submitResult = await this.submitTemplate(device, templateId);
      } catch (submitError) {
        console.log("[ApicoTemplate] Submit error:", submitError.message);
      }

      return {
        success: true,
        message: "Template berhasil dibuat dan dikirim ke Meta untuk approval",
        templateName,
        templateId,
        metaSubmitted: !!submitResult?.success,
        metaStatus: "PENDING_REVIEW",
      };

    } catch (error) {
      console.error("[ApicoTemplate] registerBillingTemplate error:", error);
      return { success: false, message: error.message };
    }
  }
}

export default ApicoTemplateService;
