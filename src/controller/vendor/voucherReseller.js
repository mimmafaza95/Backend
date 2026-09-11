import * as Sentry from "@sentry/node";
import { Op, Sequelize } from "sequelize";
import VoucherGenerator from "../../models/VoucherGenerator.js";
import { RouterOSAPI } from "node-routeros";
import {
  decryptData,
  generateRandomNumber,
  generateVoucherReseller,
  setExpiresDatePlif,
  formatUptime,
  createJournalData,
} from "../../helper/HelperAll.js";
import VendorMikrotik from "../../models/VendorMikrotik.js";
import AccountList from "../../models/AccountList.js";
import Users from "../../models/Users.js";
import Hashids from "hashids";
import HistoryPayment from "../../models/HistoryPayment.js";
import Vendor from "../../models/Vendor.js";
import axios from "axios";
import dotenv from "dotenv";
import qs from "qs";
import { DateTime } from "luxon";
import VendorPackage from "../../models/VendorPackage.js";
import UserPermissions from "../../models/UserPermissions.js";
import crypto from "crypto";

dotenv.config();

export const voucherGroupList = async (req, res) => {
  try {
    const {
      page = 1,
      pageSize = 10,
      search = null,
      field = null,
      mikrotikId = null,
    } = req.query;

    let whereCondition = {
      where: {},
      include: [
        {
          model: Users,
          required: false,
          as: "reseller",
          attributes: ["id", "name", "email"],
        },
        {
          model: Users,
          required: false,
          as: "user",
          attributes: ["id", "name", "email"],
        },
        {
          model: Vendor,
          where: {
            userId: req.userId,
            ...(mikrotikId && { vendorMikrotikId: mikrotikId }),
          },
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    };

    if (search) {
      whereCondition["where"] = {
        [Op.or]: {
          ticketCode: {
            [Op.like]: `%${search}%`,
          },
          "$user.name$": {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    if (field) {
      whereCondition["attributes"] = field.split(",");
    }

    let dataGroup = await VoucherGenerator.findAndCountAll(whereCondition);

    if (dataGroup.rows.length > 0) {
      const groupIds = dataGroup.rows.map((row) => row.id);
      const histories = await HistoryPayment.findAll({
        where: {
          paymentType: "generate_voucher_reseller",
          referenceId: { [Op.in]: groupIds },
        },
      });

      const historyMap = histories.reduce((acc, history) => {
        acc[history.referenceId] = history;
        return acc;
      }, {});

      dataGroup.rows.forEach((row) => {
        const history = historyMap[row.id];
        row.dataValues["paymentUrl"] = history ? history.paymentUrl : null;
        row.dataValues["adminFee"] = history ? history.adminFee : null;
      });
    }
    return res.json({
      success: true,
      data: dataGroup,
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

export const generateVoucher = async (req, res) => {
  const {
    voucherLength,
    voucherAmount,
    profile,
    combination,
    price,
    prefixName,
    isPassword,
    userId,
    useRadius,
    duration,
    mikrotikList,
    voucherDescription,
    resellerPrice,
    totalPrice = 0,
    lockMacAddress,
    limitUptime,
  } = req.body;
  let validateData = [];
  try {
    // return res.json(req.body)
    let getUser = null;
    if (userId) {
      getUser = await Users.findOne({
        where: {
          id: userId,
        },
        include: {
          model: UserPermissions,
        },
        raw: true,
        nest: true,
      });
    }
    if (userId) {
      if (totalPrice < 5000) {
        return res.json({
          success: false,
          message: "Total Harga reseller tidak bolah kurang dari 5.000",
        });
      }

      if (parseFloat(resellerPrice) >= price) {
        return res.json({
          success: false,
          message: "Harga jual tidak boleh lebih dari harga reseller",
        });
      }
    }

    // return res.json(req.body)
    await VoucherGenerator.build({
      voucherLength,
      voucherAmount,
      profile,
      combination,
      isPassword,
      duration,
      voucherDescription,
      mikrotikList: mikrotikList.toString(),
    }).validate();
    const ticketCode = generateRandomNumber();

    const getVendorMikrotik = await VendorMikrotik.findByPk(mikrotikList);

    const getVendor = await Vendor.findOne({
      where: {
        userId: req.userId,
        vendorMikrotikId: getVendorMikrotik ? getVendorMikrotik.id : 0,
      },
    });
    const create = await VoucherGenerator.create({
      ticketCode: ticketCode,
      userId: req.userId,
      resellerId: userId == "" || !userId ? null : userId,
      combination,
      voucherAmount,
      profile,
      duration,
      voucherDescription,
      resellerPrice: resellerPrice || 0,
      lockMacAddress,
      status: "SUCCESS", // Directly success for vendor-initiated
      limitUptime: formatUptime(limitUptime),
      statusGenerate: 0,
      voucherLength,
      price: price,
      totalPrice,
      prefix: prefixName,
      isPassword,
      mikrotikList: mikrotikList.toString(),
      useRadius: useRadius,
      vendorId: getVendor.id,
    });

    // Create OFFLINE HistoryPayment record if generated directly for a reseller
    if (userId && userId !== "") {
      const invoiceId = `TICKET-${ticketCode}`;
      await HistoryPayment.create({
        invoiceId: invoiceId,
        title: "Voucher Reseller (Approved)",
        name: getUser?.name || "Reseller",
        status: "SUCCESS",
        paymentType: "generate_voucher_reseller",
        paymentMethod: "OFFLINE",
        approveBy: "vendor",
        amount: totalPrice,
        totalAmount: totalPrice,
        adminFee: 0,
        referenceId: create.id,
        userId: userId,
        vendorId: getVendor.id,
      });
    }

    res.json({
      success: true,
      message: "Data berhasil di buat",
    });

    let bulkVoucher = [];
    for (let i = 0; i < voucherAmount; i++) {
      let accountData = {
        username: generateVoucherReseller(
          voucherLength,
          Number(combination),
          prefixName,
        ),
        profile: profile,
        voucherGeneratorId: create.id,
        durationView: "",
        status: 0,
        accountType: "voucher",
        vendorId: getVendor.id.toString(),
      };
      if (isPassword) {
        accountData["password"] = generateVoucherReseller(
          voucherLength,
          Number(combination),
          prefixName,
        );
      } else {
        accountData["password"] = accountData["username"];
      }
      bulkVoucher.push(accountData);
    }
    await AccountList.bulkCreate(bulkVoucher);
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (error["name"] === "SequelizeValidationError") {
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
        message: error["name"] ?? "",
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

export const voucherListData = async (req, res) => {
  const hashids = new Hashids("wikuHash", 6);
  const generatorId = hashids.decode(req.params.id);
  const {
    page = null,
    pageSize = null,
    search = null,
    status = null,
  } = req.query;

  try {
    // return res.json(generatorId[0])
    if (generatorId) {
      const getGroup = await VoucherGenerator.findOne({
        where: {
          id: generatorId[0],
        },
      });
      let list = [];
      let whereCondition = {
        where: {
          voucherGeneratorId: generatorId[0],
        },
      };

      if (search) {
        whereCondition.where = {
          voucherGeneratorId: generatorId[0],
          [Op.or]: {
            username: {
              [Op.like]: `%${search}%`,
            },
            password: {
              [Op.like]: `%${search}%`,
            },
          },
        };
      }

      if (status != null && status != "") {
        whereCondition.where["status"] = status;
      }

      if (page != null) {
        whereCondition["limit"] = Number(pageSize);
        whereCondition["offset"] = (Number(page) - 1) * Number(pageSize);
      }

      list = await AccountList.findAndCountAll(whereCondition);

      const usedCount = await AccountList.count({
        where: {
          voucherGeneratorId: Number(generatorId[0]),
          status: { [Op.in]: [1, "1"] },
        },
      });

      return res.json({
        success: true,
        data: list,
        group: getGroup,
        usedCount: usedCount,
      });
    } else {
      return res.json({
        success: false,
        message: "Data tidak di temukan",
      });
    }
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

export const deleteVoucher = async (req, res) => {
  const voucerdId = req.params.id;
  try {
    const getVoucher = await AccountList.findOne({
      where: {
        id: voucerdId,
      },
    });
    // return res.json(getVoucher)
    const getVendor = await Vendor.findOne({
      where: {
        id: {
          [Op.in]: getVoucher.vendorId.split(",").map((item) => Number(item)),
        },
      },
    });

    // return res.json(getVendor)

    const getMikrotikConfig = await VendorMikrotik.findOne({
      where: {
        id: getVendor.vendorMikrotikId ?? 0,
      },
      raw: true,
      nest: true,
    });

    // return res.json(getMikrotikConfig)
    let response = null;

    if (getVoucher) {
      const clientMikrotik = new RouterOSAPI({
        host: decryptData(getMikrotikConfig.host),
        port: decryptData(getMikrotikConfig.port),
        user: decryptData(getMikrotikConfig.username),
        password: decryptData(getMikrotikConfig.password),
        logging: true,
      });
      await clientMikrotik.connect();
      response = await clientMikrotik.write("/ip/hotspot/user/print", [
        `?name=${getVoucher.username}`,
      ]);

      if (response.length > 0) {
        await clientMikrotik.write("/ip/hotspot/user/remove", [
          `=numbers=${response[0]?.[".id"]}`,
        ]);
      }
      await AccountList.destroy({
        where: {
          id: voucerdId,
        },
      });
      const destroyed = await AccountList.count({ where: { id: voucerdId } });
      console.log("DELETE CHECK voucher", voucerdId, "remaining", destroyed);

      const countVoucher = await AccountList.count({
        where: {
          voucherGeneratorId: getVoucher.voucherGeneratorId,
        },
      });
      await VoucherGenerator.update(
        {
          voucherAmount: countVoucher ?? 0,
        },
        {
          where: {
            id: getVoucher.voucherGeneratorId,
          },
        },
      );
      await clientMikrotik.close();

      return res.json({
        success: true,
        message: "Voucher berhasil di hapus",
        response: response,
      });
    } else {
      return res.json({
        success: false,
        message: "Voucher tidak di temukan",
      });
    }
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

export const deleteVoucherBulk = async (req, res) => {
  const { ids } = req.body;

  if (!Array.isArray(ids) || ids.length === 0) {
    return res.json({
      success: false,
      message: "Daftar voucher tidak valid",
    });
  }

  try {
    const results = [];

    for (const id of ids) {
      const getVoucher = await AccountList.findOne({
        where: { id },
      });

      if (!getVoucher) {
        results.push({ id, success: false, message: "Voucher tidak di temukan" });
        continue;
      }

      const getVendor = await Vendor.findOne({
        where: {
          id: {
            [Op.in]: getVoucher.vendorId.split(",").map((item) => Number(item)),
          },
        },
      });

      if (!getVendor) {
        results.push({ id, success: false, message: "Vendor tidak ditemukan" });
        continue;
      }

      const getMikrotikConfig = await VendorMikrotik.findOne({
        where: { id: getVendor.vendorMikrotikId ?? 0 },
        raw: true,
        nest: true,
      });

      try {
        let response = null;
        if (getMikrotikConfig) {
          const clientMikrotik = new RouterOSAPI({
            host: decryptData(getMikrotikConfig.host),
            port: decryptData(getMikrotikConfig.port),
            user: decryptData(getMikrotikConfig.username),
            password: decryptData(getMikrotikConfig.password),
            logging: true,
          });
          await clientMikrotik.connect();
          response = await clientMikrotik.write("/ip/hotspot/user/print", [
            `?name=${getVoucher.username}`,
          ]);

          if (response.length > 0) {
            await clientMikrotik.write("/ip/hotspot/user/remove", [
              `=numbers=${response[0]?.[".id"]}`,
            ]);
          }
          await clientMikrotik.close();
        }

        await AccountList.destroy({
          where: {
            id,
          },
        });
        const destroyed = await AccountList.count({ where: { id } });
        console.log("DELETE CHECK bulk voucher", id, "remaining", destroyed);

        const countVoucher = await AccountList.count({
          where: {
            voucherGeneratorId: getVoucher.voucherGeneratorId,
          },
        });
        await VoucherGenerator.update(
          {
            voucherAmount: countVoucher ?? 0,
          },
          {
            where: {
              id: getVoucher.voucherGeneratorId,
            },
          },
        );

        results.push({ id, success: true, message: "Voucher berhasil di hapus" });
      } catch (mikrotikError) {
        results.push({ id, success: false, message: mikrotikError.toString() });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const failedCount = results.length - successCount;

    return res.json({
      success: true,
      message: `Berhasil menghapus ${successCount} dari ${ids.length} voucher`,
      data: results,
      successCount,
      failedCount,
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

export const saveToMikrotik = async (req, res) => {
  const groupId = req.params.id;
  let iseRess = true;
  const { fromType = "html" } = req.query;
  try {
    const voucherGroup = await VoucherGenerator.findByPk(groupId);
    // return res.json(voucherGroup)
    if (voucherGroup) {
      const getMikrotikConfig = await VendorMikrotik.findAll({
        where: {
          id: {
            [Op.in]: voucherGroup.mikrotikList
              .split(",")
              .map((item) => Number(item)),
          },
        },
        raw: true,
        nest: true,
      });

      let resellers;
      if (voucherGroup.resellerId) {
        resellers = await Users.findOne({
          where: {
            id: voucherGroup.resellerId,
          },
        });
      }

      const getUsersList = await AccountList.findAll({
        where: {
          voucherGeneratorId: groupId,
        },
        raw: true,
        nest: true,
      });

      await VoucherGenerator.update(
        {
          statusGenerate: 1,
        },
        {
          where: {
            id: groupId,
          },
        },
      );

      if (fromType == "html") {
        res.json({
          success: true,
          message: "Voucher sedang di proses",
        });

        iseRess = false;
      }

      for (let i = 0; i < getMikrotikConfig.length; i++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const clientMikrotik = new RouterOSAPI({
          host: decryptData(getMikrotikConfig[i].host),
          port: decryptData(getMikrotikConfig[i].port),
          user: decryptData(getMikrotikConfig[i].username),
          password: decryptData(getMikrotikConfig[i].password),
          logging: true,
        });
        try {
          await clientMikrotik.connect();
          for (let v = 0; v < getUsersList.length; v++) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            let dataCreate = [
              `=name=${getUsersList[v].username}`,
              `=profile=${getUsersList[v].profile}`,
            ];

            if (voucherGroup?.limitUptime) {
              dataCreate.push(`=limit-uptime=${voucherGroup?.limitUptime}`);
            }

            if (voucherGroup.isPassword) {
              dataCreate = dataCreate.concat([
                `=password=${getUsersList[v].password}`,
              ]);
            } else {
              dataCreate = dataCreate.concat([
                `=password=${getUsersList[v].username}`,
              ]);
            }
            await clientMikrotik.write("/ip/hotspot/user/add", dataCreate);
          }
        } catch (error) {
          console.log(error);
        } finally {
          await clientMikrotik.close();
          await VoucherGenerator.update(
            {
              statusGenerate: 2,
            },
            {
              where: {
                id: groupId,
              },
            },
          );
        }
      }
    }

    if (fromType != "html") {
      return {
        success: true,
      };
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    if (iseRess && fromType == "html") {
      return res.json({
        success: false,
        message: error.toString(),
      });
    }
  }
};

// ===== Helper: mikrotik config & existing usernames =====
const getMikrotikConfigsForGroup = async (voucherGroup) => {
  const ids = String(voucherGroup.mikrotikList || "")
    .split(",")
    .map((item) => Number(item))
    .filter((n) => !Number.isNaN(n));
  if (!ids.length) return [];
  return VendorMikrotik.findAll({
    where: {
      id: { [Op.in]: ids },
    },
    raw: true,
    nest: true,
  });
};

const collectExistingUsernames = async (configs) => {
  const existing = new Set();
  for (const cfg of configs) {
    const clientMikrotik = new RouterOSAPI({
      host: decryptData(cfg.host),
      port: decryptData(cfg.port),
      user: decryptData(cfg.username),
      password: decryptData(cfg.password),
      logging: false,
      timeout: 30,
    });
    try {
      await clientMikrotik.connect();
      const users = await clientMikrotik.write("/ip/hotspot/user/print");
      users.forEach((u) => existing.add(u.name));
    } catch (error) {
      console.log(`Mikrotik ${cfg.name || cfg.id} check error:`, error.message);
    } finally {
      await clientMikrotik.close();
    }
  }
  return existing;
};

const buildHotspotParams = (account, voucherGroup) => {
  let dataCreate = [
    `=name=${account.username}`,
    `=profile=${account.profile}`,
  ];
  if (voucherGroup?.limitUptime) {
    dataCreate.push(`=limit-uptime=${voucherGroup?.limitUptime}`);
  }
  if (voucherGroup.isPassword) {
    dataCreate = dataCreate.concat([`=password=${account.password}`]);
  } else {
    dataCreate = dataCreate.concat([`=password=${account.username}`]);
  }
  return dataCreate;
};

// ===== Detect usernames that are not yet generated to Mikrotik =====
export const checkVoucherGenerate = async (req, res) => {
  const groupId = req.params.id;
  try {
    const voucherGroup = await VoucherGenerator.findByPk(groupId);
    if (!voucherGroup) {
      return res.json({
        success: false,
        message: "Batch voucher tidak ditemukan",
      });
    }

    // Only focus on "belum terpakai" (status 0) accounts
    const accounts = await AccountList.findAll({
      where: {
        voucherGeneratorId: groupId,
        status: { [Op.in]: [0, "0"] },
      },
      attributes: ["username", "password", "profile", "status"],
      raw: true,
      nest: true,
    });

    const configs = await getMikrotikConfigsForGroup(voucherGroup);
    const existing = await collectExistingUsernames(configs);

    const generated = accounts.filter((a) => existing.has(a.username));
    const missing = accounts.filter((a) => !existing.has(a.username));

    return res.json({
      success: true,
      data: {
        groupId,
        ticketCode: voucherGroup.ticketCode,
        total: accounts.length,
        generated: generated.length,
        missingCount: missing.length,
        missing: missing.map((a) => a.username),
        statusGenerate: voucherGroup.statusGenerate,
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

// ===== Regenerate only usernames that are missing on Mikrotik =====
export const regenerateVoucher = async (req, res) => {
  const groupId = req.params.id;
  try {
    const voucherGroup = await VoucherGenerator.findByPk(groupId);
    if (!voucherGroup) {
      return res.json({
        success: false,
        message: "Batch voucher tidak ditemukan",
      });
    }

    // Only focus on "belum terpakai" (status 0) accounts
    const accounts = await AccountList.findAll({
      where: {
        voucherGeneratorId: groupId,
        status: { [Op.in]: [0, "0"] },
      },
      raw: true,
      nest: true,
    });

    const configs = await getMikrotikConfigsForGroup(voucherGroup);
    const existing = await collectExistingUsernames(configs);
    // Skip usernames already on the router & dedupe by username to avoid duplicates
    const missing = accounts.filter((a) => !existing.has(a.username));
    const missingUnique = [
      ...new Map(missing.map((a) => [a.username, a])).values(),
    ];

    let added = 0;
    const errors = [];
    const errorSet = new Set();

    for (const cfg of configs) {
      const clientMikrotik = new RouterOSAPI({
        host: decryptData(cfg.host),
        port: decryptData(cfg.port),
        user: decryptData(cfg.username),
        password: decryptData(cfg.password),
        logging: true,
        timeout: 30,
      });
      try {
        await clientMikrotik.connect();
        for (const account of missingUnique) {
          try {
            await clientMikrotik.write(
              "/ip/hotspot/user/add",
              buildHotspotParams(account, voucherGroup),
            );
            added++;
          } catch (error) {
            errorSet.add(account.username);
          }
        }
      } catch (error) {
        console.log(`Mikrotik ${cfg.name || cfg.id} connect error:`, error.message);
        missingUnique.forEach((a) => errorSet.add(a.username));
      } finally {
        await clientMikrotik.close();
      }
    }
    errorSet.forEach((u) => errors.push(u));

    // Re-check after generation to update statusGenerate
    const existingAfter = await collectExistingUsernames(configs);
    const remainingMissing = accounts.filter(
      (a) => !existingAfter.has(a.username),
    ).length;

    await VoucherGenerator.update(
      { statusGenerate: remainingMissing === 0 ? 2 : 1 },
      { where: { id: groupId } },
    );

    return res.json({
      success: true,
      added,
      failed: errors.length,
      remainingMissing,
      errors,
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

export const deleteVoucherGroup = async (req, res) => {
  const voucherId = req.params.id;
  try {
    await VoucherGenerator.destroy({
      where: {
        id: voucherId,
      },
    });

    return res.json({
      success: true,
      message: "Data berhasil di hapus",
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

export const resellerTransactionsList = async (req, res) => {
  try {
    const {
      search = "",
      page = null,
      pageSize = 10,
      status = null,
      date = null,
      mikrotikId = null,
      resellerId = null,
    } = req.query;

    const getReseller = await Users.findAll({
      where: {
        role: "reseller",
        userId: req.userId,
      },
      raw: true,
      nest: true,
    });

    let whereVendor = {
      userId: req.userId,
    };

    if (mikrotikId) {
      whereVendor["vendorMikrotikId"] = mikrotikId;
    }

    const getVendor = await Vendor.findAll({
      where: whereVendor,
      attributes: ["id"],
    });

    // return res.json(getReseller)
    let resellerIds = getReseller?.length
      ? getReseller.map((item) => item.id)
      : [];
    resellerIds = resellerIds.concat([Number(req.userId)]);

    let targetResellerIds = resellerIds;
    if (resellerId) {
      const selectedId = Number(resellerId);
      if (resellerIds.includes(selectedId)) {
        targetResellerIds = [selectedId];
      } else {
        targetResellerIds = [];
      }
    }

    let whereCondition = {
      vendorId: {
        [Op.in]: getVendor.map((item) => item.id),
      },
      paymentType: {
        [Op.in]: ["generate_voucher_reseller", "purchase_voucher_generator"],
      },
      userId: {
        [Op.in]: targetResellerIds,
      },
    };

    if (search) {
      whereCondition = {
        paymentType: {
          [Op.in]: ["generate_voucher_reseller", "purchase_voucher_generator"],
        },
        userId: {
          [Op.in]: targetResellerIds,
        },
        [Op.or]: {
          invoiceId: {
            [Op.like]: `%${search}%`,
          },
          title: {
            [Op.like]: `%${search}%`,
          },
          paymentMethod: {
            [Op.like]: `%${search}%`,
          },
          amount: {
            [Op.like]: `%${search}%`,
          },
          payload: {
            [Op.like]: `%${search}%`,
          },
          "$user.name$": {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    if (status) {
      whereCondition["status"] = status;
    }

    const history = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      include: {
        model: Users,
        attributes: ["id", "name", "email", "imageProfile"],
        required: false,
      },
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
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

export const detailInvoice = async (req, res) => {
  const { invoiceId } = req.params;
  try {
    let allWhere = {
      where: {
        invoiceId: invoiceId,
      },
      include: {
        model: Users,
        attributes: ["id", "name", "email", "imageProfile"],
        required: false,
      },
    };

    let detailTrans = await HistoryPayment.findOne(allWhere);
    return res.json({
      success: true,
      data: detailTrans,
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

export const getBalanceVoucher = async (req, res) => {
  try {
    const { type, startDate, endDate } = req.query;
    const now = DateTime.now();
    const currentYear = now.year;
    const currentMonth = now.month;

    const getReseller = await Users.findAll({
      where: {
        role: "reseller",
        userId: req.userId,
      },
      raw: true,
      nest: true,
    });

    const getVendor = await Vendor.findAll({
      where: {
        userId: req.userId,
      },
      attributes: ["id"],
    });

    // Ambil daftar reseller ID
    let resellerIds = getReseller?.length
      ? getReseller.map((item) => item.id)
      : [];
    resellerIds = resellerIds.concat([Number(req.userId)]);

    // Inisialisasi kondisi default
    let whereCondition = {
      status: "SUCCESS",
      paymentType: "purchase_voucher_generator",
      userId: {
        [Op.in]: resellerIds,
      },
      ...(req.query.mikrotikId && { vendorId: req.query.mikrotikId }),
    };

    // Tambahkan kondisi waktu berdasarkan type
    if (type === "daily") {
      const startOfDay = now.startOf("day").toFormat("yyyy-MM-dd HH:mm:ss");
      const endOfDay = now.endOf("day").toFormat("yyyy-MM-dd HH:mm:ss");
      whereCondition.createdAt = {
        [Op.between]: [startOfDay, endOfDay],
      };
    } else if (type === "weekly") {
      const startOfWeek = now.startOf("week").toISO(); // Awal minggu
      const endOfWeek = now.endOf("week").toISO(); // Akhir minggu
      whereCondition.createdAt = {
        [Op.between]: [startOfWeek, endOfWeek],
      };
    } else if (type === "monthly") {
      const startOfMonth = now.startOf("month").toFormat("yyyy-MM-dd HH:mm:ss");
      const endOfMonth = now.endOf("month").toFormat("yyyy-MM-dd HH:mm:ss");
      whereCondition.createdAt = {
        [Op.between]: [startOfMonth, endOfMonth],
      };
    } else if (type === "select_month" && startDate && endDate) {
      const start = DateTime.fromISO(startDate).toISO();
      const end = DateTime.fromISO(endDate).toISO();
      whereCondition.createdAt = {
        [Op.between]: [start, end],
      };
    } else {
      return res.status(400).json({
        success: false,
        message: "Invalid type or missing parameters",
      });
    }

    let income = await HistoryPayment.sum("amount", {
      where: whereCondition,
    });

    return res.json({
      success: true,
      income: income ?? 0,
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

export const getIncomeReseller = async (req, res) => {
  try {
    const { type, startDate, endDate, selectedResellerId } = req.query;
    const now = DateTime.now();
    const currentYear = now.year;
    const currentMonth = now.month;

    const getReseller = await Users.findAll({
      where: {
        role: "reseller",
        userId: req.userId,
      },
      raw: true,
      nest: true,
    });

    // Ambil daftar reseller ID
    let resellerIds = getReseller?.length
      ? getReseller.map((item) => item.id)
      : [];

    // Resolve Vendor ID from mikrotikId
    let targetVendorId = req.vendorId;
    if (req.query.mikrotikId) {
      const getVendorObj = await Vendor.findOne({
        where: {
          userId: req.userId,
          vendorMikrotikId: req.query.mikrotikId,
        },
      });
      if (getVendorObj) {
        targetVendorId = getVendorObj.id;
      }
    }

    // Inisialisasi kondisi default
    let whereCondition = {
      status: "SUCCESS",
      paymentType: "purchase_voucher_generator",
      vendorId: targetVendorId,
      userId: {
        [Op.in]: selectedResellerId ? [selectedResellerId] : resellerIds,
      },
    };

    let whereUser = {
      resellerId: {
        [Op.in]: selectedResellerId ? [selectedResellerId] : resellerIds,
      },
      status: "SUCCESS",
      vendorId: targetVendorId,
    };

    // Tambahkan kondisi waktu berdasarkan type
    let dateFilter = null;
    if (type === "daily") {
      const startOfDay = now.startOf("day").toFormat("yyyy-MM-dd HH:mm:ss");
      const endOfDay = now.endOf("day").toFormat("yyyy-MM-dd HH:mm:ss");
      dateFilter = {
        [Op.between]: [startOfDay, endOfDay],
      };
    } else if (type === "weekly") {
      const startOfWeek = now.startOf("week").toFormat("yyyy-MM-dd HH:mm:ss");
      const endOfWeek = now.endOf("week").toFormat("yyyy-MM-dd HH:mm:ss");
      dateFilter = {
        [Op.between]: [startOfWeek, endOfWeek],
      };
    } else if (type === "monthly") {
      const startOfMonth = now.startOf("month").toFormat("yyyy-MM-dd HH:mm:ss");
      const endOfMonth = now.endOf("month").toFormat("yyyy-MM-dd HH:mm:ss");
      dateFilter = {
        [Op.between]: [startOfMonth, endOfMonth],
      };
    } else if (type === "select_month" && startDate && endDate) {
      const start = DateTime.fromISO(startDate).toISO();
      const end = DateTime.fromISO(endDate).toISO();
      dateFilter = {
        [Op.between]: [start, end],
      };
    }

    if (dateFilter) {
      whereCondition.createdAt = dateFilter;
      whereUser.createdAt = dateFilter;
    }

    const totalPurchaseVoucher = await VoucherGenerator.count({
      where: whereUser,
    });

    let totalVoucher = await AccountList.count({
      where: {
        status: { [Op.in]: [1, "1"] }
      },
      include: {
        model: VoucherGenerator,
        required: true,
        where: whereUser,
      },
    });

    // Hitung pendapatan riil (hanya ketika voucher diaktifkan/terjual)
    let income = await HistoryPayment.sum("amount", {
      where: whereCondition,
    });

    // Hitung estimasi pendapatan (total nilai bundle voucher yang dicetak)
    let estimatedIncome = await VoucherGenerator.sum("totalPrice", {
      where: whereUser,
    });

    return res.json({
      success: true,
      income: income ?? 0,
      estimatedIncome: estimatedIncome ?? 0,
      totalPurchaseVoucher,
      totalVoucher,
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

export const getVoucherActive = async (req, res) => {
  const { mikrotikId = null } = req.query;
  let whereVendor = {
    userId: req.userId,
  };

  if (mikrotikId) {
    whereVendor["vendorMikrotikId"] = mikrotikId;
  }

  const getVendor = await Vendor.findOne({
    where: whereVendor,
  });

  if (!getVendor) {
    return res.json({
      success: false,
      data: {
        rows: [],
        count: 0,
      },
      message: "Vendor tidak ditemukan",
    });
  }

  const getMikrotikConfig = await VendorMikrotik.findOne({
    where: {
      id: Number(getVendor.vendorMikrotikId),
    },
    raw: true,
    nest: true,
  });

  if (getMikrotikConfig) {
    // return res.json(decryptData(getMikrotikConfig.host))
    const clientMikrotik = new RouterOSAPI({
      host: decryptData(getMikrotikConfig.host),
      port: decryptData(getMikrotikConfig.port),
      user: decryptData(getMikrotikConfig.username),
      password: decryptData(getMikrotikConfig.password),
      logging: true,
    });
    try {
      const getProfile = await MappingProfile.findAll({
        where: {
          vendorMikrotikId: getVendor.vendorMikrotikId,
        },
        include: {
          model: VendorPackage,
          where: {
            vendorId: getVendor.id,
            type: "voucher",
          },
        },
      });

      const profileList = getProfile.map((item) => item.profile);
      console.log(profileList, "ini profileList");
      // return res.json(getProfile)
      await clientMikrotik.connect();
      let listUser = await clientMikrotik.write("/ip/hotspot/active/print", []);
      // return res.json(listUser)
      const allUser = listUser.filter((item) =>
        profileList.includes(item.profile),
      );

      return res.json({
        success: true,
        data: allUser,
      });
    } catch (error) {
      console.log(error);
      Sentry.captureException(
        error?.["response"] ? JSON.stringify(error.response.data) : error,
      );
      return res.json({
        success: false,
        data: {
          rows: [],
          count: 0,
        },
        message: error.toString(),
      });
    } finally {
      clientMikrotik.close();
    }
  } else {
    return res.json({
      success: false,
      data: {
        rows: [],
        count: 0,
      },
      message: "Konfigurasi router belum di tambahkan",
    });
  }
};

export const generatePaymentTripay = async (history, getUser) => {
  try {
    const apiKey = process.env.API_KEY_TRIPAY;
    const privateKey = process.env.PRIVAT_KEY_TRIPAY;
    const merchantCode = process.env.TRIPAY_MERCHANT_CODE;

    const baseURrl =
      process.env.NODE_ENV === "development"
        ? "https://tripay.co.id/api-sandbox/transaction/create"
        : "https://tripay.co.id/api/transaction/create";

    const paymentMethod = "QRIS";
    const merchantRef = history.invoiceId;
    const amount = history.amount + history.adminFee;

    const signature = crypto
      .createHmac("sha256", privateKey)
      .update(merchantCode + merchantRef + amount)
      .digest("hex");

    const payload = {
      method: paymentMethod,
      merchant_ref: merchantRef,
      amount: amount,
      customer_name: getUser.name,
      customer_email: getUser.email,
      customer_phone: (
        getUser.user_permission?.whatsappNo || "081234567890"
      ).replace(/[^0-9]/g, ""),
      order_items: [
        {
          sku: "VOUCHER-RESELLER",
          name: "Voucher Reseller - " + history.invoiceId,
          price: amount,
          quantity: 1,
        },
      ],
      return_url: "https://wiku.app/",
      expired_time: Math.floor(
        DateTime.now().setZone("Asia/Jakarta").plus({ hours: 24 }).toSeconds(),
      ),
      signature: signature,
    };

    const response = await axios.post(baseURrl, payload, {
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: "Bearer " + apiKey,
      },
    });

    if (response.data.success) {
      await HistoryPayment.update(
        {
          paymentId: response.data.data.reference,
          paymentUrl: response.data.data.checkout_url,
          payload: JSON.stringify(response.data.data),
          paymentMethod: paymentMethod,
        },
        {
          where: {
            id: history.id,
          },
        },
      );
      return {
        success: true,
        paymentUrl: response.data.data.checkout_url,
      };
    } else {
      return {
        success: false,
        message: response.data.message,
      };
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.response ? error.response.data.message : error.toString(),
    };
  }
};

export const generatePaymentFlip = async (history, getUser) => {
  const btoaEncode = btoa(`${process.env.SECRET_FLIP_KEY}:`);
  let baseURrl =
    process.env.NODE_ENV == "development"
      ? "https://bigflip.id/big_sandbox_api/v2/pwf/bill"
      : "https://bigflip.id/api/v2/pwf/bill";

  let config = {
    method: "POST",
    maxBodyLength: Infinity,
    url: baseURrl,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      Authorization: "Basic " + btoaEncode,
    },
    data: qs.stringify({
      title: history.invoiceId,
      type: "SINGLE",
      step: "3",
      redirect_url: "https://wiku.app/",
      sender_name: getUser.name,
      sender_email: getUser.email,
      amount: history.amount + history.adminFee,
      expired_date: setExpiresDatePlif(3),
      is_address_required: 0,
      is_phone_number_required: 0,
      sender_bank: "qris",
      sender_bank_type: "wallet_account",
    }),
  };

  let output = {
    success: false,
    paymentUrl: null,
  };

  await axios
    .request(config)
    .then(async (response) => {
      console.log(response, "ini response nya");
      await HistoryPayment.update(
        {
          paymentId: response.data.link_id,
          paymentUrl: response.data.payment_url,
          payload: JSON.stringify(response.data),
        },
        {
          where: {
            id: history.id,
          },
        },
      );
      output["success"] = true;
      output["paymentUrl"] = response.data.payment_url;
    })
    .catch((error) => {
      Sentry.captureException(
        error?.["response"] ? JSON.stringify(error.response.data) : error,
      );
      output["message"] = error.response
        ? error.response.data
        : error.toString();
    });

  return output;
};
export const approveVoucher = async (req, res) => {
  const { id } = req.params;
  try {
    const voucherGroup = await VoucherGenerator.findOne({
      where: {
        id: id,
      },
      include: [
        {
          model: Vendor,
          where: {
            userId: req.userId,
          },
        },
        {
          model: Users,
          as: "reseller",
        },
      ],
    });

    if (!voucherGroup) {
      return res.status(404).json({
        success: false,
        message: "Data voucher tidak ditemukan atau Anda tidak memiliki akses.",
      });
    }

    if (voucherGroup.status === "SUCCESS") {
      return res.status(400).json({
        success: false,
        message: "Voucher sudah disetujui sebelumnya.",
      });
    }

    // Update status to SUCCESS
    await voucherGroup.update({
      status: "SUCCESS",
    });

    // Create History record for tracking the approval (Even if amount is 0/offline)
    const ticketCode = voucherGroup.ticketCode;
    const invoiceId = `TICKET-${ticketCode}`;

    await HistoryPayment.create({
      invoiceId: invoiceId,
      title: "Voucher Reseller (Approved)",
      name: voucherGroup.reseller?.name || "Reseller",
      status: "SUCCESS",
      paymentType: "generate_voucher_reseller",
      paymentMethod: "OFFLINE",
      approveBy: "vendor",
      amount: voucherGroup.totalPrice,
      totalAmount: voucherGroup.totalPrice,
      adminFee: 0,
      referenceId: voucherGroup.id,
      userId: voucherGroup.resellerId,
      vendorId: voucherGroup.vendorId,
    });

    // Trigger save to Mikrotik
    // Mocking response object for saveToMikrotik
    const mockRes = {
      json: (data) => console.log("Mikrotik sync background result:", data),
    };
    saveToMikrotik(
      {
        params: { id: voucherGroup.id },
        query: { fromType: "backend" },
      },
      mockRes,
    );

    return res.json({
      success: true,
      message: "Voucher berhasil disetujui dan sedang diproses ke Mikrotik",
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
