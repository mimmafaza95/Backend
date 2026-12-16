import * as Sentry from "@sentry/node";
import UserPermissions from "../../models/UserPermissions.js";
import Users from "../../models/Users.js";
import bcrypt from "bcryptjs";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import jwt from "jsonwebtoken";

import dotenv from "dotenv";
import { Op } from "sequelize";
import Vendor from "../../models/Vendor.js";
import Role from "../../models/Role.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import { listPermission } from "../../config/listPermission.js";
import { listPermissionIsp } from "../../config/listPermissionIsp.js";

const fullAdminPermissions = [...new Set([...listPermission, ...listPermissionIsp])];
import ChartOfAccount from "../../models/ChartOfAccount.js";
import UserDashboardWidget from "../../models/UserDashboardWidget.js";
dotenv.config();

export const permissionList = async (req, res) => {
  try {
    const {
      page = null,
      pageSize = 10,
      search = null,
      role = null,
      roleName = null,
      mikrotikId = null,
      reseller = "true",
      includeSelf = "false",
    } = req.query;

    let whereCondition = {};
    const rootVendorId = req.userId;

    if (!rootVendorId) {
      return res.json({
        success: true,
        data: { rows: [], count: 0 },
      });
    }

    if (includeSelf === "true") {
      // Include both the admin (self) and all sub-users
      whereCondition[Op.or] = [
        { id: rootVendorId },
        { userId: rootVendorId }
      ];
    } else {
      whereCondition.userId = rootVendorId;
    }

    if (search) {
      whereCondition[Op.and] = [
        ...(whereCondition[Op.and] || []),
        {
          [Op.or]: {
            name: { [Op.like]: `%${search}%` },
            email: { [Op.like]: `%${search}%` },
            "$user_permission.whatsappNo$": { [Op.like]: `%${search}%` },
            roleName: { [Op.like]: `%${search}%` },
          },
        },
      ];
    }

    if (reseller == "false") {
      whereCondition["role"] = {
        [Op.not]: "reseller",
      };
    }

    if (mikrotikId) {
      whereCondition["$user_permission.mikrotikAccessList$"] = {
        [Op.like]: `%${mikrotikId}%`,
      };
    }

    if (role) {
      whereCondition["role"] = role;
    }

    if (roleName) {
      whereCondition["roleName"] = roleName;
    }

    let whereAll = {
      where: whereCondition,
      include: [
        {
          model: UserPermissions,
          required: false,
        },
        {
          model: CompanyInformation,
          required: false,
          where: includeSelf === "true" ? { userId: rootVendorId } : undefined
        }
      ],
      order: [["createdAt", "DESC"]],
    };

    if (page) {
      whereAll["limit"] = Number(pageSize);
      whereAll["offset"] = Number(page - 1) * Number(pageSize);
    }

    const usersList = await Users.findAndCountAll(whereAll);
    console.log(`[Staff Map API] req.userId=${req.userId}, includeSelf=${includeSelf}, total=${usersList.count}, withCoords=${usersList.rows.filter(u => u.latitude && u.longitude).length}`);
    return res.json({
      success: true,
      data: usersList,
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

export const createUser = async (req, res) => {
  let validateData = [];
  let {
    name,
    email,
    password,
    mikrotikList,
    regionList,
    permissions,
    roleName,
    whatsappNo,
    salaryType,
    feeAmount,
    canSendWa,
  } = req.body;
  const salt = await bcrypt.genSalt();
  try {
    if (
      permissions.length == 0 &&
      roleName != "Reseller" &&
      roleName != "Penagih"
    ) {
      if (roleName === "Full Admin") {
        // Full Admin: pakai seluruh listPermission sebagai permissions
        permissions = [...fullAdminPermissions];
      } else {
        const company = await CompanyInformation.findOne({
          where: { userId: req.userId },
        });
        const companyId = company ? company.id : null;

        const getRole = await Role.findOne({
          where: {
            name: roleName,
            [Op.or]: [{ isSystem: true }, { companyId: companyId }],
          },
        });

        if (getRole && getRole.permissions) {
          permissions = getRole.permissions.split(",").map((p) => p.trim());
        } else {
          validateData.push({
            message: "Izin halaman wajib di pilih",
            path: "permissions",
          });
        }
      }
    }

    if (!roleName) {
      validateData.push({
        message: "Role wajib di isi",
        path: "roleName",
      });
    }

    if (mikrotikList.length == 0) {
      if (roleName === "Full Admin") {
        // Full Admin: otomatis ambil semua mikrotik milik vendor
        const allMikrotik = await VendorMikrotik.findAll({
          where: { userId: req.userId },
          attributes: ["id"],
        });
        mikrotikList = allMikrotik.map((m) => m.id);
      } else {
        validateData.push({
          message: "Akses mikrotik belum di pilih",
          path: "mikrotikList",
        });
      }
    }

    await Users.build({ name, email, password }).validate();

    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    const createUser = await Users.create({
      name,
      email,
      role: roleName != "Reseller" ? "vendor" : "reseller",
      roleName: roleName,
      userId: req.userId,
      password: await bcrypt.hash(password, salt),
    });

    let dataSecret = {
      userId: roleName != "Reseller" ? req.userId : createUser.id,
      name,
      email,
      mikrotikList: mikrotikList.toString(),
      role: roleName != "Reseller" ? "vendor" : "reseller",
      roleName: roleName,
      regionAccessList:
        regionList && regionList.length > 0 ? regionList.toString() : null,
    };

    if (roleName != "Reseller") {
      dataSecret["userChildId"] = createUser.id;
    } else {
      const getVendor = await Vendor.findOne({
        where: {
          vendorMikrotikId: Number(mikrotikList.toString()),
        },
      });
      if (getVendor) {
        dataSecret["vendorId"] = getVendor.id;
      }
    }

    const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);

    await Users.update(
      {
        accessToken: accessToken,
      },
      {
        where: {
          id: createUser.id,
        },
      },
    );

    if (roleName == "Full Admin") {
      if (!permissions.includes("user_management")) {
        permissions.push("user_management");
      }
    } else {
      permissions = permissions.filter((p) => p !== "user_management");
    }

    await UserPermissions.create({
      whatsappNo: whatsappNo,
      name: permissions.length > 0 ? permissions.toString() : null,
      mikrotikAccessList: mikrotikList.length ? mikrotikList.toString() : null,
      regionAccessList:
        regionList && regionList.length > 0 ? regionList.toString() : null,
      userId: createUser.id,
      salaryType: salaryType || null,
      feeAmount: feeAmount || 0,
      canSendWa: canSendWa || false,
    });

    // Sub-akun baru: snapshot layout widget dashboard dari akun induk
    // (setelah itu masing-masing bisa edit sendiri-sendiri)
    try {
      const ownerLayout = await UserDashboardWidget.findOne({
        where: { userId: req.userId },
      });
      if (ownerLayout) {
        await UserDashboardWidget.findOrCreate({
          where: { userId: createUser.id },
          defaults: { layout: ownerLayout.layout },
        });
      }
    } catch (e) {
      console.log("Seed dashboard layout sub-akun:", e.message);
    }

    if (roleName === "Penagih") {
      // Otomatis buatkan Chart of Account (COA) untuk Kolektor
      const lastCoa = await ChartOfAccount.findOne({
        where: {
          accountNo: {
            [Op.like]: `%1.1.8.%`,
          },
        },
        order: [["accountNo", "DESC"]],
      });

      let nextNo = "1.1.8.001"; // Default prefix untuk kas kolektor
      if (lastCoa && lastCoa.accountNo.startsWith("1.1.8")) {
        const lastNum = parseInt(lastCoa.accountNo.split(".").pop());
        nextNo = `1.1.8.${String(lastNum + 1).padStart(3, "0")}`;
      }

      await ChartOfAccount.create({
        accountNo: nextNo,
        accountName: `Kas Kolektor - ${name}`,
        accountType: "Aset",
        description: `Akun kas penampungan untuk kolektor ${name}`,
        userId: createUser.id,
      });
    }

    return res.json({
      success: true,
      message: "User berhasil di tambahkan",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (
      error["name"] === "SequelizeValidationError" ||
      error["name"] === "SequelizeUniqueConstraintError"
    ) {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message:
          error["name"] == "SequelizeUniqueConstraintError"
            ? "SequelizeValidationError"
            : error["name"],
        error: validateData,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

export const deleteUsers = async (req, res) => {
  const userIds = req.params.id;
  try {
    await Users.destroy({
      where: {
        id: userIds,
      },
    });

    return res.json({
      success: true,
      message: "User berhasil di hapus",
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updateUser = async (req, res) => {
  let validateData = [];
  let userIds = req.params.id;
  let {
    name,
    email,
    password,
    mikrotikList,
    regionList,
    permissions,
    roleName,
    whatsappNo,
    salaryType,
    feeAmount,
    canSendWa,
  } = req.body;
  const salt = await bcrypt.genSalt();
  try {
    if (
      permissions.length == 0 &&
      roleName != "Reseller" &&
      roleName != "Penagih"
    ) {
      if (roleName === "Full Admin") {
        // Full Admin: pakai seluruh listPermission sebagai permissions
        permissions = [...fullAdminPermissions];
      } else {
        const company = await CompanyInformation.findOne({
          where: { userId: req.userId },
        });
        const companyId = company ? company.id : null;

        const getRole = await Role.findOne({
          where: {
            name: roleName,
            [Op.or]: [{ isSystem: true }, { companyId: companyId }],
          },
        });

        if (getRole && getRole.permissions) {
          permissions = getRole.permissions.split(",").map((p) => p.trim());
        } else {
          validateData.push({
            message: "Izin halaman wajib di pilih",
            path: "permissions",
          });
        }
      }
    }

    if (!roleName) {
      validateData.push({
        message: "Role wajib di isi",
        path: "roleName",
      });
    }

    if (mikrotikList.length == 0) {
      if (roleName === "Full Admin") {
        // Full Admin: otomatis ambil semua mikrotik milik vendor
        const allMikrotik = await VendorMikrotik.findAll({
          where: { userId: req.userId },
          attributes: ["id"],
        });
        mikrotikList = allMikrotik.map((m) => m.id);
      } else {
        validateData.push({
          message: "Akses mikrotik belum di pilih",
          path: "mikrotikList",
        });
      }
    }

    const getUser = await Users.findByPk(userIds);
    await Users.build({ name, email }).validate();
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "SequelizeValidationError",
        error: validateData,
      });
    }

    let dataUpdate = {
      name,
      email,
      role: roleName != "Reseller" ? "vendor" : "reseller",
      roleName: roleName,
    };

    let dataSecret = {
      userId: roleName != "Reseller" ? req.userId : getUser.id,
      name,
      email,
      mikrotikList: mikrotikList.toString(),
      role: roleName != "Reseller" ? "vendor" : "reseller",
      roleName: roleName,
      regionAccessList:
        regionList && regionList.length > 0 ? regionList.toString() : null,
    };

    if (roleName != "Reseller") {
      dataSecret["userChildId"] = getUser.id;
    } else {
      const getVendor = await Vendor.findOne({
        where: {
          vendorMikrotikId: Number(mikrotikList.toString()),
        },
      });
      if (getVendor) {
        dataSecret["vendorId"] = getVendor.id;
      }
    }
    console.log(dataSecret, "ini data secret");
    const accessToken = jwt.sign(dataSecret, process.env.ACCESS_TOKEN_SECRET);
    await Users.update(
      {
        accessToken: accessToken,
      },
      {
        where: {
          id: getUser.id,
        },
      },
    );

    if (password) {
      dataUpdate["password"] = await bcrypt.hash(password, salt);
    }

    await Users.update(dataUpdate, {
      where: {
        id: userIds,
      },
    });

    if (roleName == "Full Admin") {
      if (!permissions.includes("user_management")) {
        permissions.push("user_management");
      }
    } else {
      permissions = permissions.filter((p) => p !== "user_management");
    }

    await UserPermissions.update(
      {
        whatsappNo: whatsappNo,
        name: permissions.length > 0 ? permissions.toString() : null,
        mikrotikAccessList: mikrotikList.length ? mikrotikList.toString() : null,
        regionAccessList:
          regionList && regionList.length > 0 ? regionList.toString() : null,
        userId: userIds,
        salaryType: salaryType !== undefined ? salaryType : undefined,
        feeAmount: feeAmount !== undefined ? feeAmount : undefined,
        canSendWa: canSendWa !== undefined ? canSendWa : undefined,
      },
      {
        where: {
          userId: userIds,
        },
      },
    );

    // Jika sebelumnya BUKAN Penagih, dan sekarang diubah jadi Penagih
    if (getUser.roleName !== "Penagih" && roleName === "Penagih") {
      const coaName = `Kas Kolektor - ${name}`;
      const existingCoa = await ChartOfAccount.findOne({
        where: {
          userId: userIds,
        },
      });

      if (!existingCoa) {
        const lastCoa = await ChartOfAccount.findOne({
          where: {
            accountNo: {
              [Op.like]: `%1.1.8.%`,
            },
          },
          order: [["accountNo", "DESC"]],
        });

        let nextNo = "1.1.8.001";
        if (lastCoa && lastCoa.accountNo.startsWith("1.1.8")) {
          const lastNum = parseInt(lastCoa.accountNo.split(".").pop());
          nextNo = `1.1.8.${String(lastNum + 1).padStart(3, "0")}`;
        }

        await ChartOfAccount.create({
          accountNo: nextNo,
          accountName: coaName,
          accountType: "Aset",
          description: `Akun kas penampungan untuk kolektor ${name}`,
          userId: getUser.id,
        });
      }
    } else if (getUser.roleName === "Penagih" && roleName !== "Penagih") {
      // Jika sebelumnya Penagih dan sekarang diubah jadi yang lain, reset data collector
      await UserPermissions.update(
        {
          salaryType: null,
          feeAmount: 0,
        },
        {
          where: {
            userId: userIds,
          },
        },
      );
    }

    return res.json({
      success: true,
      message: "User berhasil di ubah",
    });
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (
      error["name"] === "SequelizeValidationError" ||
      error["name"] === "SequelizeUniqueConstraintError"
    ) {
      validateData = validateData.concat(
        error.errors.map((item) => {
          return {
            message: item.message,
            path: item.path,
          };
        }),
      );
    }
    if (validateData.length > 0) {
      return res.status(400).json({
        success: false,
        message:
          error["name"] == "SequelizeUniqueConstraintError"
            ? "SequelizeValidationError"
            : error["name"],
        error: validateData,
      });
    } else {
      return res.status(400).json({
        success: false,
        message: error.toString(),
      });
    }
  }
};
