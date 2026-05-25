import * as Sentry from "@sentry/node";
import Users from "../../models/Users.js";
import UserPermissions from "../../models/UserPermissions.js";
import { Op } from "sequelize";
import bcrypt from "bcryptjs";
import CompanyInformation from "../../models/CompanyInformation.js";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
dotenv.config();

/**
 * List all admin users for platform management
 */
export const listAdmin = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = "" } = req.query;

    let whereCondition = {
      role: "admin",
    };

    if (search) {
      whereCondition[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
      ];
    }

    const admins = await Users.findAndCountAll({
      where: whereCondition,
      attributes: [
        "id",
        "name",
        "email",
        "imageProfile",
        "role",
        "roleName",
        "createdAt",
      ],
      include: [
        {
          model: UserPermissions,
          attributes: ["name", "whatsappNo"],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    // Process permissions to array
    const rows = admins.rows.map((admin) => {
      const permissions = admin.user_permission?.name
        ? admin.user_permission.name.split(",")
        : [];
      return {
        ...admin.toJSON(),
        permissions,
      };
    });

    return res.json({
      success: true,
      data: {
        rows,
        count: admins.count,
      },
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
 * Create a new admin user
 */
export const createAdmin = async (req, res) => {
  const { name, email, password, roleName, permissions, whatsappNo } = req.body;
  const salt = await bcrypt.genSalt();

  try {
    // Basic validation
    if (!name || !email || !password || !roleName) {
      return res.status(400).json({
        success: false,
        message: "Data wajib diisi (name, email, password, roleName)",
      });
    }

    // Check if email exists
    const existingUser = await Users.findOne({ where: { email } });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "Email sudah terdaftar",
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create user
    const newUser = await Users.create({
      name,
      email,
      password: hashedPassword,
      role: "admin",
      roleName: roleName,
    });

    // Create permissions
    await UserPermissions.create({
      userId: newUser.id,
      name: permissions && permissions.length > 0 ? permissions.toString() : "",
      whatsappNo: whatsappNo || "",
      mikrotikAccessList: null, // Admin usually doesn't need specific mikrotik access
    });

    // Generate Access Token
    const dataSecret = {
      userId: newUser.id,
      name,
      email,
      role: "admin",
    };
    const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);
    await Users.update({ accessToken }, { where: { id: newUser.id } });

    return res.json({
      success: true,
      message: "Admin berhasil ditambahkan",
      data: newUser,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Update admin user and permissions
 */
export const updateAdmin = async (req, res) => {
  const userId = req.params.id;
  const { name, email, password, roleName, permissions, whatsappNo } = req.body;
  const salt = await bcrypt.genSalt();

  try {
    const user = await Users.findByPk(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    // Cek jika email diganti dan sudah digunakan orang lain
    if (email && email !== user.email) {
      const emailCheck = await Users.findOne({
        where: { email, id: { [Op.ne]: userId } },
      });
      if (emailCheck) {
        return res.status(400).json({
          success: false,
          message: "Email sudah terdaftar",
        });
      }
    }

    let updateData = { name, email, roleName };
    if (password) {
      updateData.password = await bcrypt.hash(password, salt);
    }

    await Users.update(updateData, { where: { id: userId } });

    // Update Access Token (Sync with new profile info)
    const dataSecret = {
      userId: userId,
      name: name || user.name,
      email: email || user.email,
      role: "admin",
      mikrotikList: "",
    };
    const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);
    await Users.update({ accessToken }, { where: { id: userId } });

    // Handle Permissions (Gunakan findOrCreate agar user lama yang belum punya record permission tetap bisa diupdate)
    const [permRecord, created] = await UserPermissions.findOrCreate({
      where: { userId: userId },
      defaults: {
        userId: userId,
        name: permissions ? permissions.toString() : "",
        whatsappNo: whatsappNo || "",
        mikrotikAccessList: null,
      },
    });

    if (!created) {
      await UserPermissions.update(
        {
          name: permissions ? permissions.toString() : "",
          whatsappNo: whatsappNo || "",
        },
        { where: { userId: userId } },
      );
    }

    return res.json({
      success: true,
      message: "Admin berhasil diperbarui",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Get single admin detail
 */
export const getAdminDetail = async (req, res) => {
  try {
    const admin = await Users.findOne({
      where: { id: req.params.id, role: "admin" },
      include: [{ model: UserPermissions }],
    });

    if (!admin) {
      return res.status(404).json({
        success: false,
        message: "Admin tidak ditemukan",
      });
    }

    return res.json({
      success: true,
      data: admin,
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Delete admin user
 */
export const deleteAdmin = async (req, res) => {
  try {
    const userId = req.params.id;
    // Prevent self-deletion if needed (optional)
    if (req.userId == userId) {
      return res.status(400).json({
        success: false,
        message: "Tidak bisa menghapus akun sendiri",
      });
    }

    await Users.destroy({
      where: { id: userId, role: "admin" },
    });

    return res.json({
      success: true,
      message: "Admin berhasil dihapus",
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

/**
 * Get users map locations (Vendor & Affiliate)
 */
export const getMapLocations = async (req, res) => {
  try {
    const { roles, isRoot } = req.query;
    
    let whereCondition = {};
    
    // Set roles filter: try matching both roleName and role fields
    let roleArray = ['vendor', 'affiliate', 'affiliat'];
    if (roles) {
      roleArray = roles.split(',').map(r => r.trim());
      if (roleArray.includes('affiliat') && !roleArray.includes('affiliate')) {
        roleArray.push('affiliate');
      }
    }
    
    whereCondition[Op.or] = [
      { roleName: { [Op.in]: roleArray } },
      { role: { [Op.in]: roleArray } }
    ];

    if (isRoot === 'true') {
      whereCondition.userId = null;
    }

    // Only get users with valid coordinates
    whereCondition.latitude = { [Op.not]: null, [Op.ne]: "" };
    whereCondition.longitude = { [Op.not]: null, [Op.ne]: "" };

    const users = await Users.findAll({
      where: whereCondition,
      attributes: [
        "id", "name", "email", "imageProfile", "role", "roleName", 
        "latitude", "longitude", "isOnline", "lastOnline"
      ],
      include: [
        {
          model: CompanyInformation,
          attributes: ["name", "whatsappNo", "vendorCode"],
          required: false,
        }
      ]
    });

    const formattedUsers = users.map(u => {
        const userObj = u.toJSON();
        if (!userObj.roleName) {
            userObj.roleName = userObj.role || 'vendor';
        }
        userObj.companyName = userObj.company_information?.name || null;
        userObj.whatsappNo = userObj.company_information?.whatsappNo || userObj.whatsappNo || null;
        return userObj;
    });

    return res.json({
      success: true,
      data: formattedUsers,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

