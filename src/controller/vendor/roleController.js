import * as Sentry from "@sentry/node";
import Role from "../../models/Role.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import { Op } from "sequelize";

/**
 * Get list of roles
 * @route GET /vendor/role/list
 */
export const roleList = async (req, res) => {
  try {
    const { page = null, pageSize = 10, search = null } = req.query;

    // Get company information for the current user
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const companyId = company ? company.id : null;

    let whereCondition = {};

    if (companyId) {
      whereCondition = {
        [Op.or]: [{ isSystem: true }, { companyId: companyId }],
      };
    } else {
      whereCondition = { isSystem: true };
    }

    if (search) {
      whereCondition = {
        [Op.and]: [
          {
            [Op.or]: [{ isSystem: true }, { companyId: companyId }],
          },
          {
            [Op.or]: {
              name: {
                [Op.like]: `%${search}%`,
              },
              description: {
                [Op.like]: `%${search}%`,
              },
            },
          },
        ],
      };
    }

    let whereAll = {
      where: whereCondition,
      order: [
        ["isSystem", "DESC"],
        ["createdAt", "DESC"],
      ],
    };

    if (page) {
      whereAll["limit"] = Number(pageSize);
      whereAll["offset"] = Number(page - 1) * Number(pageSize);
    }

    const rolesList = await Role.findAndCountAll(whereAll);

    return res.json({
      success: true,
      data: rolesList,
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Get available system roles (for dropdown)
 * @route GET /vendor/role/available
 */
export const getAvailableRoles = async (req, res) => {
  try {
    // Get company information for the current user
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const companyId = company ? company.id : null;

    // Get system roles + company specific roles
    let whereCondition = {};

    if (companyId) {
      whereCondition = {
        [Op.or]: [{ isSystem: true }, { companyId: companyId }],
      };
    } else {
      whereCondition = { isSystem: true };
    }

    const roles = await Role.findAll({
      where: whereCondition,
      attributes: ["id", "name", "description", "isSystem"],
      order: [
        ["isSystem", "DESC"],
        ["name", "ASC"],
      ],
    });

    return res.json({
      success: true,
      data: roles,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Get role detail with permissions
 * @route GET /vendor/role/detail/:id
 */
export const roleDetail = async (req, res) => {
  try {
    const roleId = req.params.id;

    // Get company information for the current user
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const companyId = company ? company.id : null;

    let whereCondition = {
      id: roleId,
    };

    if (companyId) {
      whereCondition = {
        id: roleId,
        [Op.or]: [{ isSystem: true }, { companyId: companyId }],
      };
    } else {
      whereCondition = {
        id: roleId,
        isSystem: true,
      };
    }

    const role = await Role.findOne({
      where: whereCondition,
      include: [
        {
          model: CompanyInformation,
          attributes: ["id", "name"],
        },
      ],
    });

    if (!role) {
      return res.status(404).json({
        success: false,
        message: "Role tidak ditemukan",
      });
    }

    return res.json({
      success: true,
      data: role,
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Create new role
 * @route POST /vendor/role/create
 */
export const createRole = async (req, res) => {
  let validateData = [];
  const { name, description, permissions } = req.body;

  try {
    if (!name) {
      validateData.push({
        message: "Nama role wajib di isi",
        path: "name",
      });
    }

    if (!permissions || permissions.length === 0) {
      validateData.push({
        message: "Izin halaman wajib di pilih",
        path: "permissions",
      });
    }

    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    // Get company information for the current user
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const companyId = company ? company.id : null;

    // Check if role name already exists for this company
    const existingRole = await Role.findOne({
      where: {
        name: { [Op.like]: name },
        companyId: companyId,
      },
    });

    if (existingRole) {
      return res.status(400).json({
        success: false,
        message: "Nama role sudah digunakan",
        error: [{ message: "Nama role sudah digunakan", path: "name" }],
      });
    }

    const newRole = await Role.create({
      name,
      description: description || null,
      permissions: Array.isArray(permissions) ? permissions.join(",") : String(permissions || ""),
      companyId: companyId,
      createdBy: req.userId,
      isSystem: false,
    });

    return res.json({
      success: true,
      message: "Role berhasil di tambahkan",
      data: newRole,
    });
  } catch (error) {
    Sentry.captureException(error);
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => ({
          message: item.message,
          path: item.path,
        })),
      );
    }

    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Update role
 * @route PUT /vendor/role/update/:id
 */
export const updateRole = async (req, res) => {
  let validateData = [];
  const roleId = req.params.id;
  const { name, description, permissions } = req.body;

  try {
    // Get company information for the current user
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const companyId = company ? company.id : null;

    let whereCondition = {
      id: roleId,
    };

    if (companyId) {
      whereCondition = {
        id: roleId,
        companyId: companyId,
      };
    } else {
      whereCondition = {
        id: roleId,
        isSystem: false,
      };
    }

    const role = await Role.findOne({
      where: whereCondition,
    });

    if (!role) {
      return res.status(404).json({
        success: false,
        message: "Role tidak ditemukan",
      });
    }

    if (role.isSystem) {
      return res.status(403).json({
        success: false,
        message: "Tidak dapat mengubah role system",
      });
    }

    if (!name) {
      validateData.push({
        message: "Nama role wajib di isi",
        path: "name",
      });
    }

    if (!permissions || permissions.length === 0) {
      validateData.push({
        message: "Izin halaman wajib di pilih",
        path: "permissions",
      });
    }

    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    // Check if role name already exists for this company (excluding current role)
    const existingRole = await Role.findOne({
      where: {
        name: { [Op.like]: name },
        companyId: companyId,
        id: { [Op.ne]: roleId },
      },
    });

    if (existingRole) {
      return res.status(400).json({
        success: false,
        message: "Nama role sudah digunakan",
        error: [{ message: "Nama role sudah digunakan", path: "name" }],
      });
    }

    await role.update({
      name,
      description: description || null,
      permissions: Array.isArray(permissions) ? permissions.join(",") : String(permissions || ""),
    });

    return res.json({
      success: true,
      message: "Role berhasil di ubah",
      data: role,
    });
  } catch (error) {
    Sentry.captureException(error);
    if (error["name"] === "SequelizeValidationError") {
      validateData = validateData.concat(
        error.errors.map((item) => ({
          message: item.message,
          path: item.path,
        })),
      );
    }

    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Delete role
 * @route DELETE /vendor/role/delete/:id
 */
export const deleteRole = async (req, res) => {
  const roleId = req.params.id;

  try {
    // Get company information for the current user
    const company = await CompanyInformation.findOne({
      where: { userId: req.userId },
    });

    const companyId = company ? company.id : null;

    let whereCondition = {
      id: roleId,
    };

    if (companyId) {
      whereCondition = {
        id: roleId,
        companyId: companyId,
      };
    } else {
      whereCondition = {
        id: roleId,
        isSystem: false,
      };
    }

    const role = await Role.findOne({
      where: whereCondition,
    });

    if (!role) {
      return res.status(404).json({
        success: false,
        message: "Role tidak ditemukan",
      });
    }

    if (role.isSystem) {
      return res.status(403).json({
        success: false,
        message: "Tidak dapat menghapus role system",
      });
    }

    await role.destroy();

    return res.json({
      success: true,
      message: "Role berhasil di hapus",
    });
  } catch (error) {
    Sentry.captureException(error);
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};
