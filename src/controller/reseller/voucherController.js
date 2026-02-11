import { Op } from "sequelize";
import VoucherGenerator from "../../models/VoucherGenerator.js";
import Users from "../../models/Users.js";
import HistoryPayment from "../../models/HistoryPayment.js";
import * as Sentry from "@sentry/node";
import axios from "axios";
import dotenv from "dotenv";
import {
  generateRandomNumber,
  generateVoucherReseller,
  setExpiresDatePlif,
} from "../../helper/HelperAll.js";
import UserPermissions from "../../models/UserPermissions.js";
import Vendor from "../../models/Vendor.js";
import AccountList from "../../models/AccountList.js";
import qs from "qs";
import crypto from "crypto";
import { DateTime } from "luxon";
import BalanceReseller from "../../models/BalanceReseller.js";
import VendorPackage from "../../models/VendorPackage.js";
import { createJournalData } from "../../helper/HelperAll.js";
import { saveToMikrotik } from "../vendor/voucherReseller.js";

dotenv.config();

export const voucherGroupList = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = null, field = null } = req.query;

    let whereCondition = {
      where: {
        resellerId: req.userId,
      },
      include: [
        {
          model: Users,
          as: "reseller",
          attributes: ["id", "name", "email"],
        },
        {
          model: Users,
          as: "user",
          attributes: ["id", "name", "email"],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    };

    if (search) {
      whereCondition["where"] = {
        resellerId: req.userId,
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
    for (let i = 0; i < dataGroup.rows.length; i++) {
      const history = await HistoryPayment.findOne({
        where: {
          paymentType: "generate_voucher_reseller",
          referenceId: dataGroup.rows[i].id,
        },
      });
      dataGroup.rows[i]["paymentUrl"] = null;
      dataGroup.rows[i].dataValues["adminFee"] = null;
      if (history) {
        dataGroup.rows[i].dataValues["paymentUrl"] = history.paymentUrl;
        dataGroup.rows[i].dataValues["adminFee"] = history.adminFee;
      }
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

export const voucherListData = async (req, res) => {
  const generatorId = req.params.id;

  const {
    page = null,
    pageSize = null,
    search = null,
    status = null,
  } = req.query;

  try {
    if (generatorId) {
      const getGroup = await VoucherGenerator.findOne({
        where: {
          id: generatorId,
        },
      });

      // return res.json(getGroup)
      let list = [];
      let whereCondition = {
        where: {
          voucherGeneratorId: generatorId,
        },
      };

      if (search) {
        whereCondition.where = {
          voucherGeneratorId: generatorId,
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

      return res.json({
        success: true,
        data: list,
        group: getGroup,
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

export const generateVoucher = async (req, res) => {
  let {
    voucherLength,
    voucherAmount,
    profile,
    combination,
    price,
    prefixName,
    isPassword,
    useRadius,
    duration,
    mikrotikList,
    voucherDescription,
    resellerPrice,
    totalPrice,
    lockMacAddress,
    vendorPackageId,
    paymentMethod = "gateway",
  } = req.body;
  let validateData = [];
  try {
    // return res.json(req.body)
    const getUser = await Users.findOne({
      where: {
        id: req.userId,
      },
      include: {
        model: UserPermissions,
      },
      raw: true,
      nest: true,
    });

    // return res.json(getUser)
    if (!getUser.user_permission) {
      return res.json({
        success: false,
        message: "Anda tidak ada hak akses untuk ini.",
      });
    }

    const allowedMikrotiks = getUser.user_permission.mikrotikAccessList
      .split(",")
      .map(Number);
    if (
      mikrotikList &&
      Array.isArray(mikrotikList) &&
      mikrotikList.length > 0
    ) {
      // Ensure the requested Mikrotiks are allowed for this user
      mikrotikList = mikrotikList
        .map(Number)
        .filter((id) => allowedMikrotiks.includes(id));
      if (mikrotikList.length === 0) mikrotikList = [allowedMikrotiks[0]];
    } else {
      mikrotikList = [
        allowedMikrotiks[0] ||
          Number(getUser.user_permission.mikrotikAccessList),
      ];
    }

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

    // Enforce pricing if vendorPackageId is provided
    if (vendorPackageId) {
      const vPackage = await VendorPackage.findByPk(vendorPackageId);
      if (vPackage) {
        price = vPackage.price;
        resellerPrice = vPackage.resellerPrice || vPackage.price;
        totalPrice = Number(resellerPrice) * Number(voucherAmount);
      }
    }

    if (!resellerPrice) {
      return res.status(400).json({
        success: false,
        error: [
          {
            path: "resellerPrice",
            message: "Harga jual wajib di isi",
          },
        ],
      });
    }

    // return res.json(mikrotikList)
    const ticketCode = generateRandomNumber();
    const create = await VoucherGenerator.create({
      ticketCode: ticketCode,
      userId: getUser.userId,
      resellerId: req.userId,
      combination,
      voucherAmount,
      profile,
      duration,
      voucherDescription,
      resellerPrice,
      lockMacAddress,
      status: "PENDING",
      statusGenerate: 0,
      voucherLength,
      price: price,
      totalPrice,
      prefix: prefixName,
      isPassword,
      mikrotikList: mikrotikList.toString(),
      useRadius: useRadius,
      vendorId: req.vendorId,
    });

    const getVendorData = await Vendor.findAll({
      where: {
        vendorMikrotikId: {
          [Op.in]: mikrotikList.map((item) => Number(item)),
        },
      },
      attributes: ["id"],
      raw: true,
      nest: true,
    });

    let listIdVendor = getVendorData.map((item) => item.id);
    // Generate all voucher data first
    let accounts = [];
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
        vendorId: listIdVendor.toString(),
      };
      if (isPassword) {
        accountData["password"] = generateVoucherReseller(
          voucherLength,
          Number(combination),
          prefixName,
        );
      }
      accounts.push(accountData);
    }
    // Bulk insert for better performance
    if (accounts.length > 0) {
      await AccountList.bulkCreate(accounts);
    }

    if (getUser) {
      let adminFee = 750 + Number(totalPrice) * (6 / 100);
      let paymentStatus = "PENDING";
      let voucherStatus = "PENDING";
      let approveBy = null;

      if (paymentMethod === "balance") {
        adminFee = Number(totalPrice) * (6 / 100); // 6% without flat fee for balance
        const totalAmountReseller = Number(totalPrice) + adminFee;
        const resellerBalance = await BalanceReseller.findOne({
          where: { userId: req.userId, vendorId: req.vendorId },
        });

        if (!resellerBalance || resellerBalance.balance < totalAmountReseller) {
          return res.status(400).json({
            success: false,
            message:
              "Saldo Reseller tidak mencukupi (Tersedia: " +
              (resellerBalance?.balance || 0) +
              ")",
          });
        }

        // Deduct Balance from Reseller
        await resellerBalance.update({
          balance: Number(resellerBalance.balance) - totalAmountReseller,
        });

        // Increase Vendor Balance
        const vendor = await Vendor.findByPk(req.vendorId);
        await vendor.update({
          balance: Number(vendor.balance) + Number(totalPrice),
        });

        paymentStatus = "SUCCESS";
        voucherStatus = "SUCCESS";
        approveBy = "system";
      }

      const invoiceId = `TICKET-${ticketCode}`;
      const generatePayment = await HistoryPayment.create({
        invoiceId: invoiceId,
        title: "Generate Voucher",
        name: getUser.name,
        status: paymentStatus,
        paymentType: "generate_voucher_reseller",
        paymentMethod: paymentMethod === "balance" ? "SALDO" : "TRIPAY",
        approveBy: approveBy,
        amount: totalPrice,
        totalAmount: Number(totalPrice) + adminFee,
        adminFee: adminFee,
        referenceId: create.id,
        userId: req.userId,
        vendorId: req.vendorId,
      });

      if (paymentMethod === "balance") {
        // Create Journal for Reseller Balance Deduction
        await createJournalData(
          generatePayment,
          req.vendorId,
          "VR",
          "105", // Akun Saldo / Kas
          "303", // Akun Pendapatan Voucher
          "in",
        );

        await VoucherGenerator.update(
          { status: "SUCCESS" },
          { where: { id: create.id } },
        );

        if (!useRadius) {
          saveToMikrotik({
            params: { id: create.id },
            query: { fromType: "backend" },
          });
        }
      } else {
        await generatePaymentTripay(generatePayment, getUser);
      }
    }

    res.json({
      success: true,
      message: "Data berhasil di buat",
    });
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

export const createPayment = async (req, res) => {
  const { ticketCode } = req.body;
  try {
    const getUser = await Users.findByPk(req.userId, {
      include: {
        model: UserPermissions,
      },
    });
    const getHistoryPayment = await HistoryPayment.findOne({
      where: {
        invoiceId: `TICKET-${ticketCode}`,
      },
    });
    const generate = await generatePaymentTripay(getHistoryPayment, getUser);
    if (generate?.["success"]) {
      await HistoryPayment.update(
        {
          status: "PENDING",
        },
        {
          where: {
            id: getHistoryPayment.id,
          },
        },
      );

      await VoucherGenerator.update(
        {
          status: "PENDING",
        },
        {
          where: {
            ticketCode,
          },
        },
      );
    }
    return res.json(generate);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.toString(),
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

    const paymentMethod = "QRIS2";
    const merchantRef = history.invoiceId;
    const amount = Number(history.amount) + Number(history.adminFee);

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
      sender_email: getUser.email,
      amount: Number(history.amount) + Number(history.adminFee),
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

export const deleteVoucherGroup = async (req, res) => {
  try {
    await VoucherGenerator.destroy({
      where: {
        id: req.params.id,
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

export const VoucherTransaction = async (req, res) => {
  try {
    const {
      search = "",
      page = null,
      pageSize = 10,
      status = null,
    } = req.query;

    const getReseller = await Users.findAll({
      where: {
        id: req.userId,
      },
      raw: true,
      nest: true,
    });

    let resellerIds = getReseller?.length
      ? getReseller.map((item) => item.id)
      : [];
    resellerIds = resellerIds.concat([Number(req.userId)]);
    let whereCondition = {
      vendorId: req.vendorId,
      paymentType: {
        [Op.in]: ["generate_voucher_reseller", "purchase_voucher_generator"],
      },
      userId: {
        [Op.in]: resellerIds,
      },
    };

    if (search) {
      whereCondition = {
        paymentType: {
          [Op.in]: ["generate_voucher_reseller", "purchase_voucher_generator"],
        },
        vendorId: req.vendorId,
        userId: {
          [Op.in]: resellerIds,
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
    // return res.json(invoiceId)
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

export const topUpBalance = async (req, res) => {
  const { amount } = req.body;
  try {
    const getUser = await Users.findByPk(req.userId);
    if (!amount || amount < 10000) {
      return res.status(400).json({
        success: false,
        message: "Minimal top up Rp 10.000",
      });
    }

    const invoiceId = `TOPUP-RS-${generateRandomNumber()}`;
    const generatePayment = await HistoryPayment.create({
      invoiceId: invoiceId,
      title: "Top Up Saldo Reseller",
      name: getUser.name,
      status: "PENDING",
      paymentType: "topup_reseller",
      paymentMethod: "TRIPAY",
      amount: Number(amount),
      totalAmount: Number(amount) + 750, // Flat admin fee for topup
      adminFee: 750,
      userId: req.userId,
      vendorId: req.vendorId,
    });

    const tripay = await generatePaymentTripay(generatePayment, getUser);
    return res.json(tripay);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const topUpHistory = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = null } = req.query;
    let whereCondition = {
      userId: req.userId,
      paymentType: "topup_reseller",
    };

    if (search) {
      whereCondition[Op.or] = [
        { invoiceId: { [Op.like]: `%${search}%` } },
        { status: { [Op.like]: `%${search}%` } },
      ];
    }

    const { count, rows } = await HistoryPayment.findAndCountAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    return res.json({
      success: true,
      data: {
        rows,
        count,
      },
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const rePayTopUp = async (req, res) => {
  const { invoiceId } = req.body;
  try {
    const getUser = await Users.findByPk(req.userId);
    const getHistoryPayment = await HistoryPayment.findOne({
      where: {
        invoiceId: invoiceId,
        userId: req.userId,
        paymentType: "topup_reseller",
        status: "PENDING",
      },
    });

    if (!getHistoryPayment) {
      return res.status(404).json({
        success: false,
        message: "Transaksi tidak ditemukan atau sudah dibayar",
      });
    }

    const generate = await generatePaymentTripay(getHistoryPayment, getUser);
    return res.json(generate);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.toString(),
    });
  }
};
