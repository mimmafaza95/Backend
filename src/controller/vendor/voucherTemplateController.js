import * as Sentry from "@sentry/node";
import VoucherTemplate from "../../models/VoucherTemplate.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import Vendor from "../../models/Vendor.js";
import { Op } from "sequelize";

/**
 * Get list of voucher templates (default + company-specific)
 */
export const templateList = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 20,
      search = null,
      isPassword = null,
    } = req.query;

    let companyId = null;

    if (req.role === "reseller") {
      const vendor = await Vendor.findOne({
        where: { id: req.vendorId },
      });
      companyId = vendor?.companyInformationId;
    } else {
      const company = await CompanyInformation.findOne({
        where: { userId: req.userId },
      });
      companyId = company?.id;
    }

    let whereCondition = {
      isActive: true,
    };

    // Build the OR condition dynamically
    const orConditions = [
      { isDefault: true }, // Default templates (system-wide)
      { companyInformationId: null }, // Templates without company
    ];

    // Only add company-specific condition if companyId exists
    if (companyId) {
      orConditions.push({ companyInformationId: companyId });
    }

    whereCondition[Op.or] = orConditions;

    // Filter by isPassword if specified
    if (isPassword !== null && isPassword !== undefined && isPassword !== "") {
      whereCondition.isPassword = isPassword === "true" || isPassword === true;
    }

    if (search) {
      whereCondition.name = { [Op.like]: `%${search}%` };
    }

    const templates = await VoucherTemplate.findAndCountAll({
      where: whereCondition,
      order: [
        ["isDefault", "DESC"],
        ["sortOrder", "ASC"],
        ["createdAt", "DESC"],
      ],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    return res.json({
      success: true,
      data: templates,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Get single template by ID
 */
export const templateDetail = async (req, res) => {
  try {
    const { id } = req.params;

    const template = await VoucherTemplate.findByPk(id);

    if (!template) {
      return res.status(404).json({
        success: false,
        message: "Template tidak ditemukan",
      });
    }

    return res.json({
      success: true,
      data: template,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Create new template
 */
export const templateCreate = async (req, res) => {
  try {
    const { name, htmlTemplate, thumbnail, sortOrder, isPassword, colors } =
      req.body;

    console.log(req.body, "ini data colors");
    // Get company information for current user
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    if (!company) {
      return res.status(400).json({
        success: false,
        message: "Company information tidak ditemukan",
      });
    }

    // Validate required fields
    await VoucherTemplate.build({
      name,
      htmlTemplate,
    }).validate();

    const template = await VoucherTemplate.create({
      name,
      htmlTemplate,
      thumbnail: thumbnail || null,
      sortOrder: sortOrder || 0,
      isDefault: false, // User-created templates are never default
      isActive: true,
      isPassword: isPassword || false,
      isPassword: isPassword || false,
      companyInformationId: company.id,
      colors: colors || null,
    });

    return res.json({
      success: true,
      message: "Template berhasil dibuat",
      data: template,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);

    if (error.name === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error.name,
        error: error.errors.map((item) => ({
          message: item.message,
          path: item.path,
        })),
      });
    }

    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Update template
 */
export const templateUpdate = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, htmlTemplate, thumbnail, sortOrder, isActive, colors } =
      req.body;

    // Get company information for current user
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    // Find template
    const template = await VoucherTemplate.findByPk(id);

    if (!template) {
      return res.status(404).json({
        success: false,
        message: "Template tidak ditemukan",
      });
    }

    // Check if user owns this template (cannot edit default templates)
    if (template.isDefault) {
      return res.status(403).json({
        success: false,
        message: "Default template tidak dapat diedit",
      });
    }

    if (template.companyInformationId !== company?.id) {
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki akses ke template ini",
      });
    }

    // Update template
    await VoucherTemplate.update(
      {
        name: name || template.name,
        htmlTemplate: htmlTemplate || template.htmlTemplate,
        thumbnail: thumbnail !== undefined ? thumbnail : template.thumbnail,
        sortOrder: sortOrder !== undefined ? sortOrder : template.sortOrder,
        isActive: isActive !== undefined ? isActive : template.isActive,
        colors: colors !== undefined ? colors : template.colors,
      },
      {
        where: { id },
      },
    );

    const updatedTemplate = await VoucherTemplate.findByPk(id);

    return res.json({
      success: true,
      message: "Template berhasil diperbarui",
      data: updatedTemplate,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);

    if (error.name === "SequelizeValidationError") {
      return res.status(400).json({
        success: false,
        message: error.name,
        error: error.errors.map((item) => ({
          message: item.message,
          path: item.path,
        })),
      });
    }

    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Delete template
 */
export const templateDelete = async (req, res) => {
  try {
    const { id } = req.params;

    // Get company information for current user
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    // Find template
    const template = await VoucherTemplate.findByPk(id);

    if (!template) {
      return res.status(404).json({
        success: false,
        message: "Template tidak ditemukan",
      });
    }

    // Check if user owns this template (cannot delete default templates)
    if (template.isDefault) {
      return res.status(403).json({
        success: false,
        message: "Default template tidak dapat dihapus",
      });
    }

    if (template.companyInformationId !== company?.id) {
      return res.status(403).json({
        success: false,
        message: "Anda tidak memiliki akses ke template ini",
      });
    }

    await VoucherTemplate.destroy({
      where: { id },
    });

    return res.json({
      success: true,
      message: "Template berhasil dihapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};
