import MessageTemplate from "../../models/MessageTemplate.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import AiMessageTemplateService from "../../services/AiMessageTemplateService.js";

// Helper function to get company from request
const getCompanyFromRequest = async (req) => {
  const company = await CompanyInformation.findOne({
    where: { userId: req.userId },
  });
  return company;
};

// Get list of message templates
export const getTemplateList = async (req, res) => {
  try {
    const company = await getCompanyFromRequest(req);
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company tidak ditemukan" });
    }

    const { type, isActive } = req.query;
    const whereClause = { companyInformationId: company.id };

    if (type) {
      whereClause.type = type;
    }
    if (isActive !== undefined) {
      whereClause.isActive = isActive === "true";
    }

    const templates = await MessageTemplate.findAll({
      where: whereClause,
      order: [
        ["isDefault", "DESC"],
        ["createdAt", "DESC"],
      ],
    });

    return res.json({ success: true, data: templates });
  } catch (error) {
    console.error("Error getting template list:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Get template detail
export const getTemplateDetail = async (req, res) => {
  try {
    const company = await getCompanyFromRequest(req);
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company tidak ditemukan" });
    }

    const { id } = req.params;
    const template = await MessageTemplate.findOne({
      where: { id, companyInformationId: company.id },
    });

    if (!template) {
      return res
        .status(404)
        .json({ success: false, message: "Template tidak ditemukan" });
    }

    return res.json({ success: true, data: template });
  } catch (error) {
    console.error("Error getting template detail:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Create new template
export const createTemplate = async (req, res) => {
  try {
    const company = await getCompanyFromRequest(req);
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company tidak ditemukan" });
    }

    const { name, type, content, description, isDefault, isActive } = req.body;

    // If setting as default, unset other defaults of same type
    if (isDefault) {
      await MessageTemplate.update(
        { isDefault: false },
        { where: { companyInformationId: company.id, type } },
      );
    }

    const template = await MessageTemplate.create({
      name,
      type,
      content,
      description,
      isDefault: isDefault || false,
      isActive: isActive !== undefined ? isActive : true,
      companyInformationId: company.id,
    });

    return res.json({
      success: true,
      message: "Template berhasil dibuat",
      data: template,
    });
  } catch (error) {
    console.error("Error creating template:", error);
    if (error.name === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: error.errors.map((e) => ({ path: e.path, message: e.message })),
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Update template
export const updateTemplate = async (req, res) => {
  try {
    const company = await getCompanyFromRequest(req);
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company tidak ditemukan" });
    }

    const { id } = req.params;
    const { name, type, content, description, isDefault, isActive } = req.body;

    const template = await MessageTemplate.findOne({
      where: { id, companyInformationId: company.id },
    });

    if (!template) {
      return res
        .status(404)
        .json({ success: false, message: "Template tidak ditemukan" });
    }

    // If setting as default, unset other defaults of same type
    if (isDefault && !template.isDefault) {
      await MessageTemplate.update(
        { isDefault: false },
        {
          where: {
            companyInformationId: company.id,
            type: type || template.type,
          },
        },
      );
    }

    await template.update({
      name: name || template.name,
      type: type || template.type,
      content: content || template.content,
      description:
        description !== undefined ? description : template.description,
      isDefault: isDefault !== undefined ? isDefault : template.isDefault,
      isActive: isActive !== undefined ? isActive : template.isActive,
    });

    return res.json({
      success: true,
      message: "Template berhasil diupdate",
      data: template,
    });
  } catch (error) {
    console.error("Error updating template:", error);
    if (error.name === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: error.errors.map((e) => ({ path: e.path, message: e.message })),
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Delete template
export const deleteTemplate = async (req, res) => {
  try {
    const company = await getCompanyFromRequest(req);
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company tidak ditemukan" });
    }

    const { id } = req.params;
    const template = await MessageTemplate.findOne({
      where: { id, companyInformationId: company.id },
    });

    if (!template) {
      return res
        .status(404)
        .json({ success: false, message: "Template tidak ditemukan" });
    }

    await template.destroy();

    return res.json({
      success: true,
      message: "Template berhasil dihapus",
    });
  } catch (error) {
    console.error("Error deleting template:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Get default template by type
export const getDefaultTemplateByType = async (req, res) => {
  try {
    const company = await getCompanyFromRequest(req);
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company tidak ditemukan" });
    }

    const { type } = req.params;
    let template = await MessageTemplate.findOne({
      where: {
        companyInformationId: company.id,
        type,
        isDefault: true,
        isActive: true,
      },
    });

    // If no default template, get any active template of that type
    if (!template) {
      template = await MessageTemplate.findOne({
        where: { companyInformationId: company.id, type, isActive: true },
        order: [["createdAt", "DESC"]],
      });
    }

    if (!template) {
      return res.status(404).json({
        success: false,
        message: "Template tidak ditemukan untuk tipe ini",
      });
    }

    return res.json({ success: true, data: template });
  } catch (error) {
    console.error("Error getting default template:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Get available variables for templates (same as whatsappBot)
export const getAvailableVariables = async (req, res) => {
  try {
    const variables = [
      { key: "[nama_pelanggan]", description: "Nama pelanggan" },
      { key: "[id_pelanggan]", description: "ID/Kode pelanggan" },
      { key: "[wilayah]", description: "Nama wilayah/region" },
      { key: "[odp]", description: "Nama ODP" },
      { key: "[paket]", description: "Nama paket internet" },
      { key: "[harga_paket]", description: "Harga paket (format Rupiah)" },
      { key: "[company_email]", description: "Email perusahaan" },
      { key: "[company_whatsapp]", description: "Nomor WhatsApp perusahaan" },
      { key: "[username]", description: "Username pelanggan" },
      { key: "[password]", description: "Password pelanggan" },
      { key: "[ppn]", description: "Jumlah PPN (format Rupiah)" },
      { key: "[jatuh_tempo]", description: "Tanggal jatuh tempo" },
      { key: "[tanggal_tagihan]", description: "Tanggal tagihan" },
      { key: "[total]", description: "Total tagihan (format Rupiah)" },
      { key: "[invoice_id]", description: "Nomor invoice" },
      { key: "[status_pembayaran]", description: "Status pembayaran" },
      { key: "[payment_link]", description: "Link pembayaran online" },
    ];

    return res.json({ success: true, data: variables });
  } catch (error) {
    console.error("Error getting variables:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Set template as default
export const setAsDefault = async (req, res) => {
  try {
    const company = await getCompanyFromRequest(req);
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company tidak ditemukan" });
    }

    const { id } = req.params;
    const template = await MessageTemplate.findOne({
      where: { id, companyInformationId: company.id },
    });

    if (!template) {
      return res
        .status(404)
        .json({ success: false, message: "Template tidak ditemukan" });
    }

    // Unset other defaults of same type
    await MessageTemplate.update(
      { isDefault: false },
      { where: { companyInformationId: company.id, type: template.type } },
    );

    // Set this template as default
    await template.update({ isDefault: true });

    return res.json({
      success: true,
      message: "Template berhasil dijadikan default",
      data: template,
    });
  } catch (error) {
    console.error("Error setting default template:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// AI Generate template
export const aiGenerateTemplate = async (req, res) => {
  try {
    const company = await getCompanyFromRequest(req);
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company tidak ditemukan" });
    }

    const { prompt, type } = req.body;

    const content = await AiMessageTemplateService.generateTemplate(
      prompt,
      type,
      company.name,
    );

    return res.json({
      success: true,
      data: content,
    });
  } catch (error) {
    console.error("Error AI generating template:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
