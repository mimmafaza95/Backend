import * as Sentry from "@sentry/node";
import Vendor from "../../models/Vendor.js";
import Users from "../../models/Users.js";
import { Op, Sequelize, fn, col } from "sequelize";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import Member from "../../models/Member.js";
import Hashids from "hashids";
import UserPermissions from "../../models/UserPermissions.js";
import bcrypt from "bcryptjs";
import RekeningVendor from "../../models/RekeningVendor.js";
import CompanyInformation from "../../models/CompanyInformation.js";
import BussinessHistoryPayment from "../../models/BussinessHistoryPayment.js";
import LogActivity from "../../models/LogActivity.js";
import HistoryPayment from "../../models/HistoryPayment.js";
const hashids = new Hashids("wikuHash", 6);

export const listVendor = async (req, res) => {
  try {
    const {
      page = null,
      pageSize = 10,
      search = null,
      status = null,
      subscriptionStatus = null,
      sortBy = "createdAt",
      sortOrder = "DESC",
    } = req.query;

    let wherePackage = {};

    if (req.query?.["package"]) {
      wherePackage = {
        packageId: Number(req.query["package"]) || null,
      };
    }

    // Filter by subscription status
    if (subscriptionStatus) {
      wherePackage.status = subscriptionStatus;
    }

    let whereCondition = {
      where: {
        role: "vendor",
        userId: null,
      },
      include: [
        {
          model: CompanyInformation,
        },
        {
          model: Vendor,
          attributes: [
            "name",
            "id",
            "email",
            "vendorLogo",
            "status",
            "whatsappNo",
          ],
          required: false,
        },
        {
          model: VendorSubscription,
          required: false,
          where: wherePackage,
          attributes: [
            "id",
            "status",
            "paymentStatus",
            "packageId",
            "endDate",
            "startDate",
            "maxCustomer",
          ],
          include: {
            model: Package,
            required: false,
            attributes: ["name", "id", "slug"],
          },
        },
        {
          model: RekeningVendor,
          attributes: ["id", "balance"],
          required : false
        },
      ],
      attributes: [
        "id",
        "name",
        "email",
        "verifiedAt",
        "imageProfile",
        "createdAt",
        "role",
      ],
      distinct: true,
      order: [[sortBy, sortOrder]],
    };

    if (page) {
      whereCondition["limit"] = Number(pageSize);
      whereCondition["offset"] = (Number(page) - 1) * Number(pageSize);
    }

    if (search) {
      whereCondition["where"] = {
        role: "vendor",
        userId: null,
        [Op.or]: {
          name: {
            [Op.like]: `%${search}%`,
          },
          email: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }
    const countVendor = await Users.count({
      where: whereCondition.where,
      include: [
        {
          model: VendorSubscription,
          required: false,
          where: wherePackage,
        },
      ],
    });

    let data = await Users.findAll(whereCondition);
    for (let i = 0; i < data.length; i++) {
      const userDetial = data[i];
      let countMember = await Member.count({
        include: {
          model: Vendor,
          attributes : ["id"],
          where: {
            userId: userDetial.id,
          },
        },
      });

      data[i].dataValues["totalCustomer"] = countMember;
    }
    return res.json({
      success: true,
      data: {
        rows: data,
        count: countVendor,
      },
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const vendorDetail = async (req, res) => {
  const userId = hashids.decode(req.params.id);
  try {
    const users = await Users.findOne({
      where: {
        id: userId,
      },
      attributes: [
        "id",
        "name",
        "email",
        "verifiedAt",
        "imageProfile",
        "createdAt",
      ],
      include: [
        {
          model: Vendor,
        },
        {
          model: CompanyInformation,
        },
        {
          model: VendorSubscription,
          include: {
            model: Package,
          },
        },
        {
          model: UserPermissions,
          attributes: ["name", "id", "mikrotikAccessList", "whatsappNo"],
        },
        {
          model: RekeningVendor,
        },
      ],
    });

    const countMember = await Member.count({
      include: {
        model: Vendor,
        where: {
          userId: users.id,
        },
      },
    });

    if (users.user_permission) {
      users.user_permission.dataValues["name"] =
        users.user_permission.name.split(",");
    }

    return res.json({
      success: true,
      data: users,
      countMember,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updateVendorProfile = async (req, res) => {
  try {
    const salt = await bcrypt.genSalt();
    const userId = req.params.id;
    const { name, email, password = null } = req.body;

    let bodyForm = {
      name,
      email,
    };

    if (password) {
      bodyForm["password"] = await bcrypt.hash(password, salt);
    }

    await Users.update(bodyForm, {
      where: {
        id: userId,
      },
    });

    return res.json({
      success: true,
      message: "User barhasil di ubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updatePackageVendor = async (req, res) => {
  const userId = req.params.id;
  try {
    // return res.json(req.body)
    await VendorSubscription.update(req.body, {
      where: {
        userId: userId,
      },
    });
    return res.json({
      success: true,
      message: "Paket berhasil di ubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const updatePermissions = async (req, res) => {
  const userId = req.params.id;
  let { permission } = req.body;
  try {
    await UserPermissions.update(
      {
        name: permission.toString(),
      },
      {
        where: {
          userId: userId,
        },
      },
    );

    return res.json({
      success: true,
      message: "Permission berhasil di ubah",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const deleteUser = async (req, res) => {
  try {
    const userId = req.params.id;
    await Users.destroy({
      where: {
        id: userId,
      },
    });
    return res.json({
      success: true,
      data: "Data berhasil di hapus",
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

// ==================== NEW: VENDOR STATUS MANAGEMENT ====================

/**
 * Update subscription status (active/disable/suspended)
 */
export const updateSubscriptionStatus = async (req, res) => {
  try {
    const userId = req.params.id;
    const { status, reason = null } = req.body;

    const validStatuses = ["active", "disable", "suspended", "trial"];
    if (!validStatuses.includes(status)) {
      return res.json({
        success: false,
        message: `Status tidak valid. Gunakan: ${validStatuses.join(", ")}`,
      });
    }

    await VendorSubscription.update(
      {
        status,
      },
      {
        where: {
          userId: userId,
        },
      },
    );

    // Log activity
    await LogActivity.create({
      title: `<span>Status Langganan Diubah</span>`,
      message: `Status langganan diubah menjadi "${status}"${reason ? `. Alasan: ${reason}` : ""}`,
      method: "PUT",
      payload: JSON.stringify({ status, reason }),
      icon: "pi pi-cog",
      severity: status === "active" ? "success" : "warning",
      action: "subscription_status_change",
      userId: userId,
    });

    return res.json({
      success: true,
      message: `Status berhasil diubah menjadi ${status}`,
    });
  } catch (error) {
    console.log(error);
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
 * Extend subscription period
 */
export const extendSubscription = async (req, res) => {
  try {
    const userId = req.params.id;
    const { days = 30, reason = "Perpanjangan manual oleh admin" } = req.body;

    const subscription = await VendorSubscription.findOne({
      where: { userId },
    });

    if (!subscription) {
      return res.json({
        success: false,
        message: "Subscription tidak ditemukan",
      });
    }

    // Calculate new end date
    const currentEndDate = new Date(subscription.endDate);
    const newEndDate = new Date(
      currentEndDate.getTime() + days * 24 * 60 * 60 * 1000,
    );

    await VendorSubscription.update(
      {
        endDate: newEndDate,
        status: "active",
      },
      {
        where: { userId },
      },
    );

    // Log activity
    await LogActivity.create({
      title: `<span>Langganan Diperpanjang</span>`,
      message: `Langganan diperpanjang ${days} hari. ${reason}`,
      method: "PUT",
      payload: JSON.stringify({ days, newEndDate, reason }),
      icon: "pi pi-calendar-plus",
      severity: "success",
      action: "subscription_extend",
      userId: userId,
    });

    return res.json({
      success: true,
      message: `Langganan berhasil diperpanjang ${days} hari`,
      data: {
        oldEndDate: currentEndDate,
        newEndDate: newEndDate,
      },
    });
  } catch (error) {
    console.log(error);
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
 * Get subscription history
 */
export const getSubscriptionHistory = async (req, res) => {
  try {
    const userId = hashids.decode(req.params.id);

    const history = await BussinessHistoryPayment.findAll({
      where: {
        userId: userId[0],
      },
      include: [
        {
          model: VendorSubscription,
          include: [
            {
              model: Package,
              attributes: ["name", "id"],
            },
          ],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: 50,
    });

    return res.json({
      success: true,
      data: history,
    });
  } catch (error) {
    console.log(error);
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
 * Get vendor activity timeline
 */
export const getVendorTimeline = async (req, res) => {
  try {
    const userId = hashids.decode(req.params.id);

    const activities = await LogActivity.findAll({
      where: {
        userId: userId[0],
      },
      order: [["createdAt", "DESC"]],
      limit: 50,
    });

    return res.json({
      success: true,
      data: activities,
    });
  } catch (error) {
    console.log(error);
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
 * Get vendor transaction history (member payments)
 */
export const getVendorTransactions = async (req, res) => {
  try {
    const userId = hashids.decode(req.params.id);
    const { page = 1, pageSize = 20, status = null } = req.query;

    // Get all vendor IDs for this user
    const vendors = await Vendor.findAll({
      where: { userId: userId[0] },
      attributes: ["id"],
    });

    const vendorIds = vendors.map((v) => v.id);

    let whereCondition = {
      vendorId: {
        [Op.in]: vendorIds,
      },
    };

    if (status) {
      whereCondition.status = status;
    }

    const transactions = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      include: [
        {
          model: Member,
          attributes: ["id", "username", "whatsappNo", "customerCode"],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    // Calculate total revenue
    const totalRevenue = await HistoryPayment.sum("amount", {
      where: {
        ...whereCondition,
        status: "SUCCESS",
      },
    });

    return res.json({
      success: true,
      data: transactions,
      totalRevenue: totalRevenue || 0,
    });
  } catch (error) {
    console.log(error);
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
 * Get vendor statistics
 */
export const getVendorStats = async (req, res) => {
  try {
    const userId = hashids.decode(req.params.id);

    // Get all vendor IDs for this user
    const vendors = await Vendor.findAll({
      where: { userId: userId[0] },
      attributes: ["id", "name", "balance"],
    });

    const vendorIds = vendors.map((v) => v.id);

    // Count members
    const totalMembers = await Member.count({
      where: {
        vendorId: {
          [Op.in]: vendorIds,
        },
      },
    });

    // Active members
    const activeMembers = await Member.count({
      where: {
        vendorId: {
          [Op.in]: vendorIds,
        },
        status: 1,
      },
    });

    // Total revenue
    const totalRevenue = await HistoryPayment.sum("amount", {
      where: {
        vendorId: {
          [Op.in]: vendorIds,
        },
        status: "SUCCESS",
      },
    });

    // This month revenue
    const currentDate = new Date();
    const currentMonth = currentDate.getMonth() + 1;
    const currentYear = currentDate.getFullYear();

    const monthlyRevenue = await HistoryPayment.sum("amount", {
      where: {
        vendorId: {
          [Op.in]: vendorIds,
        },
        status: "SUCCESS",
        [Op.and]: [
          Sequelize.where(fn("MONTH", col("createdAt")), currentMonth),
          Sequelize.where(fn("YEAR", col("createdAt")), currentYear),
        ],
      },
    });

    // Transaction count
    const transactionCount = await HistoryPayment.count({
      where: {
        vendorId: {
          [Op.in]: vendorIds,
        },
        status: "SUCCESS",
      },
    });

    // Total balance across all vendors
    const totalBalance = vendors.reduce((sum, v) => sum + (v.balance || 0), 0);

    return res.json({
      success: true,
      data: {
        totalMembers,
        activeMembers,
        inactiveMembers: totalMembers - activeMembers,
        totalRevenue: totalRevenue || 0,
        monthlyRevenue: monthlyRevenue || 0,
        transactionCount,
        totalBalance,
        vendorCount: vendors.length,
      },
    });
  } catch (error) {
    console.log(error);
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
 * Bulk update vendor status
 */
export const bulkUpdateStatus = async (req, res) => {
  try {
    const { userIds, status, reason = "" } = req.body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.json({
        success: false,
        message: "userIds harus berupa array dan tidak boleh kosong",
      });
    }

    const validStatuses = ["active", "disable", "suspended"];
    if (!validStatuses.includes(status)) {
      return res.json({
        success: false,
        message: `Status tidak valid. Gunakan: ${validStatuses.join(", ")}`,
      });
    }

    await VendorSubscription.update(
      {
        status,
      },
      {
        where: {
          userId: {
            [Op.in]: userIds,
          },
        },
      },
    );

    // Log activities for each user
    for (const userId of userIds) {
      await LogActivity.create({
        title: `<span>Status Langganan Diubah (Bulk)</span>`,
        message: `Status langganan diubah menjadi "${status}"${reason ? `. Alasan: ${reason}` : ""}`,
        method: "PUT",
        payload: JSON.stringify({ status, reason, bulk: true }),
        icon: "pi pi-cog",
        severity: status === "active" ? "success" : "warning",
        action: "subscription_status_change_bulk",
        userId: userId,
      });
    }

    return res.json({
      success: true,
      message: `${userIds.length} vendor berhasil diubah statusnya menjadi ${status}`,
    });
  } catch (error) {
    console.log(error);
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
 * Bulk extend subscription
 */
export const bulkExtendSubscription = async (req, res) => {
  try {
    const {
      userIds,
      days = 30,
      reason = "Perpanjangan massal oleh admin",
    } = req.body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.json({
        success: false,
        message: "userIds harus berupa array dan tidak boleh kosong",
      });
    }

    const subscriptions = await VendorSubscription.findAll({
      where: {
        userId: {
          [Op.in]: userIds,
        },
      },
    });

    for (const subscription of subscriptions) {
      const currentEndDate = new Date(subscription.endDate);
      const newEndDate = new Date(
        currentEndDate.getTime() + days * 24 * 60 * 60 * 1000,
      );

      await VendorSubscription.update(
        {
          endDate: newEndDate,
          status: "active",
        },
        {
          where: { userId: subscription.userId },
        },
      );

      await LogActivity.create({
        title: `<span>Langganan Diperpanjang (Bulk)</span>`,
        message: `Langganan diperpanjang ${days} hari. ${reason}`,
        method: "PUT",
        payload: JSON.stringify({ days, newEndDate, reason, bulk: true }),
        icon: "pi pi-calendar-plus",
        severity: "success",
        action: "subscription_extend_bulk",
        userId: subscription.userId,
      });
    }

    return res.json({
      success: true,
      message: `${subscriptions.length} langganan berhasil diperpanjang ${days} hari`,
    });
  } catch (error) {
    console.log(error);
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
 * Export vendor data
 */
export const exportVendorData = async (req, res) => {
  try {
    const { format = "json", status = null, packageId = null } = req.query;

    let wherePackage = {};
    if (status) {
      wherePackage.status = status;
    }
    if (packageId) {
      wherePackage.packageId = Number(packageId);
    }

    const data = await Users.findAll({
      where: {
        role: "vendor",
        userId: null,
      },
      include: [
        {
          model: CompanyInformation,
          attributes: ["name", "email", "whatsappNo", "address"],
        },
        {
          model: VendorSubscription,
          where:
            Object.keys(wherePackage).length > 0 ? wherePackage : undefined,
          required: Object.keys(wherePackage).length > 0,
          include: [
            {
              model: Package,
              attributes: ["name"],
            },
          ],
        },
        {
          model: RekeningVendor,
          attributes: ["balance"],
        },
      ],
      attributes: ["id", "name", "email", "createdAt", "verifiedAt"],
    });

    // Get member counts
    const exportData = await Promise.all(
      data.map(async (user) => {
        const vendors = await Vendor.findAll({
          where: { userId: user.id },
          attributes: ["id"],
        });

        const memberCount = await Member.count({
          where: {
            vendorId: {
              [Op.in]: vendors.map((v) => v.id),
            },
          },
        });

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          companyName: user.company_information?.name,
          companyEmail: user.company_information?.email,
          whatsapp: user.company_information?.whatsappNo,
          address: user.company_information?.address,
          package: user.vendor_subcription?.package?.name,
          subscriptionStatus: user.vendor_subcription?.status,
          endDate: user.vendor_subcription?.endDate,
          balance: user.rekening_vendor?.balance || 0,
          memberCount,
          vendorCount: vendors.length,
          createdAt: user.createdAt,
          verifiedAt: user.verifiedAt,
        };
      }),
    );

    return res.json({
      success: true,
      data: exportData,
      total: exportData.length,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};
