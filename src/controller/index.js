import Package from "../models/Package.js";
import PackageList from "../models/PackageList.js";
import * as Sentry from "@sentry/node";
import PaymentMethod from "../models/PaymentMethod.js";
import { Op, Sequelize } from "sequelize";
import Vendor from "../models/Vendor.js";
import VendorVoucher from "../models/VendorVoucher.js";
import dotenv from "dotenv";
import axios from "axios";
import HistoryPayment from "../models/HistoryPayment.js";
import { transporter } from "../config/Mailer.js";
import { sendNotifUser } from "../helper/WebPush.js";
import VendorVoucherComment from "../models/VendorVoucherComment.js";
import CompanyInformation from "../models/CompanyInformation.js";
import VendorSubscription from "../models/VendorSubscription.js";
import Users from "../models/Users.js";
import UserPermissions from "../models/UserPermissions.js";
import crypto from "crypto";
import { DateTime } from "luxon";
import JournalVoucher from "../models/JournalVoucher.js";
import VendorAppSetting from "../models/VendorAppSetting.js";
import { createJournalPaymentSubs, createJournalPaymentVoucher } from "../helper/HelperAll.js";
import invoiceList from "../config/invoice.js";

dotenv.config();

export const testRouterClient = async (req, res) => {
  try {
    const message = {
      icon: "success",
      title: "Berhasil",
      message: `Whatsapp berhasil terhubung`,
      type: "notif",
      isState: true,
      role: "vendor",
      state: {
        key: "qrScan",
        value: 1,
      },
      isStore: false,
    };
    await sendNotifUser([req.userId], message);
    // t(`message-${req.userId}`,message)
    return res.json({
      success: true,
      message: "Success",
    });
  } catch (error) {
    return res.json({
      success: false,
      message: error.toString(),
    });
  }
};

export const getListPackages = async (req, res) => {
  try {
    const packages = await Package.findAll({
      include: {
        model: PackageList,
      },
    });

    return res.json({
      success: true,
      data: packages,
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

export const getPaymentMethodList = async (req, res) => {
  try {
    const list = await PaymentMethod.findAll({
      where: {},
    });

    return res.json({
      success: true,
      data: list,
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

export const getListVendor = async (req, res) => {
  try {
    const { page = 1, pageSize = 10, search = null, field = null } = req.query;

    let whereCondition = {
      where: {
        status: 1,
      },
      include: [
        {
          model: VendorVoucher,
          attributes: ["id", "vendorId"],
          required: true,
        },
      ],
      attributes: [
        "name",
        "vendorCode",
        "vendorLogo",
        "id",
        "createdAt",
        "address",
      ],
      order: [["createdAt", "DESC"]],
    };

    let count = await Vendor.findAll(whereCondition);

    whereCondition["offset"] = (Number(page) - 1) * Number(pageSize);
    whereCondition["limit"] = Number(pageSize);

    if (field) {
      whereCondition["attributes"] = field.split(",");
    }

    if (search) {
      whereCondition["where"] = {
        status: 1,
        [Op.or]: {
          name: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    const data = await Vendor.findAll(whereCondition);

    return res.json({
      success: true,
      data: {
        count: count.length,
        rows: data,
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

export const getVoucherList = async (req, res) => {
  try {
    const vendorId = req.params.id;
    // return res.json(vendorId)
    const { search = null, pageSize = 10, page = 1 } = req.query;

    const getVendor = await Vendor.findOne({
      where: {
        vendorCode: vendorId,
      },
      attributes: [
        "name",
        "id",
        "vendorLogo",
        "vendorCode",
        "address",
        "status",
        "bannerImage",
        "shopDescription",
      ],
      include: {
        model: CompanyInformation,
        attributes: ["id", "name", "address"],
      },
    });

    let totalSold = await HistoryPayment.count({
      where: {
        status: "SUCCESS",
        paymentType: "purchase_voucher",
        vendorId: getVendor.id,
      },
    });

    if (!getVendor) {
      return res.json({
        success: false,
        message: "Vendor not found",
      });
    }

    let whereCondition = {
      vendorId: getVendor.id,
    };

    if (search) {
      whereCondition = {
        vendorId: getVendor.id,
        [Op.or]: {
          name: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }

    let voucherList = await VendorVoucher.findAndCountAll({
      where: whereCondition,
      order: [["createdAt", "DESC"]],
      raw: true,
      nest: true,
    });

    const result = await VendorVoucherComment.findAll({
      where: {
        vendorId: getVendor.id,
      },
      attributes: [
        [Sequelize.fn("AVG", Sequelize.col("rating")), "avgRating"],
        [Sequelize.fn("COUNT", Sequelize.col("id")), "totalComments"],
      ],
    });

    return res.json({
      success: true,
      data: voucherList,
      vendor: getVendor,
      totalRate: result.length > 0 ? result[0] : null,
      totalSold,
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

export const checkoutVoucher = async (req, res) => {
  try {
    const { voucherId, email, whatsappNo, paymentMethod } = req.body;
    const voucher = await VendorVoucher.findOne({
      where: {
        id: voucherId,
      },
      include: {
        model: Vendor,
      },
      raw: true,
      nest: true,
    });

    if (!voucher) {
      return res.json({
        success: false,
        message: "Voucher tidak ditemukan",
      });
    }

    const gatewayFee = 750;
    const adminFeeWiku = voucher.price * (10 / 100);
    const totalToPay = voucher.price + gatewayFee;
    const invoiceId = generateInvoiceVcr();

    const apiKey = process.env.API_KEY_TRIPAY;
    const privateKey = process.env.PRIVAT_KEY_TRIPAY;
    const merchantCode = process.env.TRIPAY_MERCHANT_CODE || "T34661";

    const baseURrl =
      process.env.NODE_ENV === "development"
        ? "https://tripay.co.id/api-sandbox/transaction/create"
        : "https://tripay.co.id/api/transaction/create";

    const expiryTimestamp = Math.floor(
      DateTime.now().setZone("Asia/Jakarta").plus({ hours: 24 }).toSeconds(),
    );

    const signature = crypto
      .createHmac("sha256", privateKey)
      .update(merchantCode + invoiceId + totalToPay)
      .digest("hex");

    const payload = {
      method: "QRIS",
      merchant_ref: invoiceId,
      amount: totalToPay,
      customer_name: email.split("@")[0],
      customer_email: email,
      customer_phone: whatsappNo || "-",
      order_items: [
        {
          sku: "VCR-" + voucher.id,
          name: "Voucher " + voucher.name,
          price: voucher.price,
          quantity: 1,
        },
        {
          sku: "FEE",
          name: "Biaya Layanan",
          price: gatewayFee,
          quantity: 1,
        },
      ],
      return_url: "https://wiku.app/checkout_status?code=" + invoiceId,
      expired_time: expiryTimestamp,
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
      const tripayData = response.data.data;
      const createPayment = await HistoryPayment.create({
        invoiceId: invoiceId,
        paymentId: tripayData.reference,
        paymentUrl: tripayData.checkout_url,
        payload: JSON.stringify({
          amount: voucher.price,
          gatewayFee: gatewayFee,
          adminFee: adminFeeWiku,
          voucherId: voucher.id,
          voucherName: voucher.name,
          email: email,
          whatsappNo: whatsappNo,
          name: email.split("@")[0],
          ...tripayData,
        }),
        title: `Pembelian voucher`,
        name: email,
        referenceId: voucher.id,
        paymentType: "purchase_voucher",
        paymentMethod: paymentMethod || "QRIS",
        amount: voucher.price,
        totalAmount: totalToPay,
        description: "",
        adminFee: adminFeeWiku,
        gatewayFee: gatewayFee,
        status: "PENDING",
        monthYear: null,
        vendorId: voucher.vendorId,
      });

      const transports = transporter(
        process.env.SMTP_HOST,
        process.env.SMTP_USERNAME,
        process.env.SMTP_PASSWORD,
        process.env.SMTP_PORT,
      );
      transports.sendMail({
        from: `Wiku ID <${process.env.SMTP_USERNAME}>`,
        to: email,
        subject: "Pembelian voucher",
        context: {
          name: email.split("@")[0],
          vendorName: voucher.vendor.name,
          invoice_id: invoiceId,
          harga: new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
          }).format(voucher.price),
          tanggal: new Intl.DateTimeFormat("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }).format(createPayment.createdAt),
          status: "PENDING",
          url: tripayData.checkout_url,
        },
        template: "notif_pending",
      });

      return res.json({
        success: true,
        paymentUrl: createPayment.paymentUrl,
        invoiceId: createPayment.invoiceId,
      });
    } else {
      return res.json({
        success: false,
        message: response.data.message,
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error.response ? error.response.data.message : error.toString(),
    });
  }
};

const generateInvoiceVcr = () => {
  const timestamp = new Date().getTime(); // Dapatkan timestamp saat ini
  return `VCR-${timestamp}`;
};

export const getCheckoutStatus = async (req, res) => {
  try {
    const invoiceId = req.query.invoiceId || req.query.code;

    let history = await HistoryPayment.findOne({
      where: {
        invoiceId: invoiceId,
        paymentType: "purchase_voucher",
      },
    });
    if (history) {
      let payloads = JSON.parse(history.payload);
      const voucher = await VendorVoucher.findOne({
        where: {
          id: payloads?.["voucherId"],
        },
        attributes: ["id", "name"],
      });
      history.dataValues["voucher"] = voucher;
    }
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

export const updateSubs = async (req, res) => {
  try {
    const getSubs = await VendorSubscription.findAll({
      include: {
        model: Package,
      },
    });
    for (let i = 0; i < getSubs.length; i++) {
      const element = getSubs[i];
      await VendorSubscription.update(
        {
          price: element.package.price,
        },
        {
          where: {
            id: element.id,
          },
        },
      );
    }

    return res.json({
      success: true,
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

export const getCompanyInfo = async (req, res) => {
  try {
    const companyCode = req.params.id;
    const getCompany = await CompanyInformation.findOne({
      where: {
        vendorCode: companyCode,
      },
      include: {
        model: VendorAppSetting,
      },
    });

    const listUser = await Users.findAll({
      where: {
        userId: getCompany.userId,
        roleName: {
          [Op.in]: ["CS", "Teknisi"],
        },
      },
      attributes: ["id", "name", "email", "role", "roleName"],
      include: [
        {
          model: UserPermissions,
          attributes: ["whatsappNo"],
        },
      ],
    });

    if (!getCompany) {
      return res.json({
        success: false,
        message: "Data tidak di temukan",
      });
    }

    return res.json({
      success: true,
      data: getCompany,
      listUser: listUser,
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

export const getListCompanySubs = async (req, res) => {
  try {
    const getCompanySubs = await VendorSubscription.findAll({
      include: {
        model: Package,
        where: {
          slug: {
            [Op.in]: ["business", "enterprise"],
          },
        },
        attributes: [],
      },
      attributes: ["userId"],
    });

    const getCompany = await CompanyInformation.findAll({
      where: {
        userId: getCompanySubs.map((item) => item.userId),
      },
      attributes: ["id", "name", "vendorLogo", "vendorCode"],
    });

    return res.json({
      success: true,
      data: getCompany,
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

export const getJournalByInvoice = async (req, res) => {
  try {
    const now = DateTime.now();
    const startOfMonth = now.startOf("month").toFormat("yyyy-MM-dd HH:mm:ss");
    const endOfMonth = now.endOf("month").toFormat("yyyy-MM-dd HH:mm:ss");
   
    // await JournalVoucher.destroy({
    //   where: {
    //     invoiceId: {
    //       [Op.in]: invoiceList.map((item) => item.invoiceId),
    //     },
    //   },
    // });

    // return res.json(listInv)
    const getInvoice = await HistoryPayment.findAll({
      where: {
        approveBy: "system",
        status : "SUCCESS",
        createdAt: {
          [Op.between]: [startOfMonth, endOfMonth],
        },
        "$journal_voucher.id$": { [Op.is]: null },
        paymentType: {
          [Op.in]: ["purchase_voucher", "purchase_subscription"],
        },
      },
      attributes: ["id", "name", "invoiceId", "paymentType", "amount"],
      include: {
        model: JournalVoucher,
        required: false,
      },
    });

    // for (let i = 0; i < getInvoice.length; i++) {
    //   if(getInvoice[i].paymentType == 'purchase_subscription'){
    //     await createJournalPaymentSubs(getInvoice[i].id, "105");
    //   }else{
    //     await createJournalPaymentVoucher(getInvoice[i].id);
    //   }
    // }

    return res.json({
      success: true,
      data: getInvoice,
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
