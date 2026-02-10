import * as Sentry from "@sentry/node";
import HistoryPayment from "../../models/HistoryPayment.js";
import { DateTime } from "luxon";
import { Op } from "sequelize";
import {
  decryptData,
  generateInvoiceIDCustomer,
  getLastDateOfCurrentMonth,
} from "../../helper/HelperAll.js";
import Member from "../../models/Member.js";
import Users from "../../models/Users.js";
import {
  setPaymentDefault,
  setPaymentStepDirectApi,
  setPaymentFlip,
  setPaymentMidtrans,
  setPaymentTripay,
  setPaymentXendit,
  getFlipBankList,
} from "../../helper/paymentGetway.js";
import Vendor from "../../models/Vendor.js";
import axios from "axios";
import RekeningVendor from "../../models/RekeningVendor.js";
import TaxMasters from "../../models/TaxModule.js";
import HistoryPaymentDetail from "../../models/HistoryPaymentDetail.js";
import CompanyInformation from "../../models/CompanyInformation.js";

export const getBilling = async (req, res) => {
  try {
    // return res.json(req.memberId)
    let billings = await HistoryPayment.findOne({
      where: {
        memberId: req.memberId,
        monthYear: DateTime.now().setZone("Asia/Jakarta").toFormat("yyyy-MM"),
      },
      include: {
        model: Member,
        attributes: ["id", "customerCode"],
        include: {
          model: Vendor,
          attributes: ["id", "name", "vendorLogo", "email"],
        },
      },
      order: [["createdAt", "DESC"]],
    });

    const getMember = await Member.findOne({
      where: {
        id: Number(req.memberId),
      },
      attributes: ["memberType"],
    });

    return res.json({
      success: true,
      data: billings,
      memberType: getMember?.memberType,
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

export const billingsList = async (req, res) => {
  try {
    let {
      page = 1,
      pageSize = 10,
      search = null,
      startDate = null,
      endDate = null,
      status = null,
    } = req.query;

    let whereCondition = {
      where: {
        memberId: req.memberId,
      },
      include: {
        model: Member,
        attributes: ["id", "customerCode"],
      },
      order: [["createdAt", "DESC"]],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    };

    if (search) {
      whereCondition.where = {
        memberId: req.memberId,
        [Op.or]: {
          title: {
            [Op.like]: `%${search}%`,
          },
          invoiceId: {
            [Op.like]: `%${search}%`,
          },
        },
      };
    }
    // return res.json(tglMulai)
    if (startDate && endDate) {
      let tglMulai = DateTime.fromFormat(startDate, "yyyy-MM", {
        zone: "Asia/Jakarta",
      })
        .startOf("month")
        .toJSDate();
      let tglAkhir = DateTime.fromFormat(endDate, "yyyy-MM", {
        zone: "Asia/Jakarta",
      })
        .startOf("month")
        .toJSDate();
      whereCondition.where["createdAt"] = {
        [Op.between]: [tglMulai, tglAkhir],
      };
    }

    if (status) {
      whereCondition.where["status"] = status;
    }

    const billings = await HistoryPayment.findAndCountAll(whereCondition);

    return res.json({
      success: true,
      data: billings,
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

export const historyPaymentDetail = async (req, res) => {
  try {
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

export const paymentBilling = async (req, res) => {
  try {
    const { historyPaymentId, paymentMethod, senderBankType } = req.body;
    // return res.json(req.body)
    const history = await HistoryPayment.findOne({
      where: {
        id: historyPaymentId,
      },
      include: [
        {
          model: Member,
          required: true,
          attributes: ["customerCode", "id", "price", "vendorId"],
          include: {
            model: Users,
            required: true,
            attributes: ["id", "name", "email"],
          },
        },
      ],
      raw: true,
      nest: true,
    });

    const akhirBulan = getLastDateOfCurrentMonth();

    let vendor = await Vendor.findOne({
      where: {
        id: history.member.vendorId,
      },
      raw: true,
      nest: true,
    });

    const getRekeneing = await RekeningVendor.findOne({
      where: {
        userId: vendor.userId,
      },
    });

    vendor["key1"] = getRekeneing.key1;
    vendor["key2"] = getRekeneing.key2;

    const tglSekarang = DateTime.now().setZone("Asia/Jakarta").toFormat("dd");
    const parmas = {
      vendor: vendor,
      members: history.member,
      amount: history.totalAmount + history.adminFee,
      akhirBulan: akhirBulan - Number(tglSekarang),
      history: history,
      paymentMethod,
      senderBankType,
      origin: req.headers.origin,
    };
    // return res.json(parmas)
    let response = {
      success: false,
      paymentUrl: null,
    };

    if (history) {
      const isNewMethod =
        paymentMethod && paymentMethod !== history.paymentMethod;

      // Only skip if we already have a URL AND it's the same payment method
      if (!history.paymentUrl || isNewMethod) {
        if (getRekeneing.vendorPaymentType === "default") {
          response = await setPaymentStepDirectApi(parmas);
        }

        if (getRekeneing.vendorPaymentType === "midtrans") {
          response = await setPaymentMidtrans(parmas);
        }

        if (getRekeneing.vendorPaymentType === "xendit") {
          response = await setPaymentXendit(parmas);
        }

        if (getRekeneing.vendorPaymentType === "tripay") {
          response = await setPaymentTripay(parmas);
        }
      } else {
        response["success"] = true;
        response["paymentUrl"] = history.paymentUrl;
        response["data"] =
          typeof history.payload === "string"
            ? JSON.parse(history.payload)
            : history.payload;
      }

      return res.json(response);
    } else {
      return res.json({
        success: false,
        message: "Tagihan tidak di temukan",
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

export const getListPaymentChannel = async (req, res) => {
  try {
    const userId = req.query.userId;

    let apiKey = process.env.API_KEY_TRIPAY;

    if (userId) {
      const getRekening = await RekeningVendor.findOne({
        where: {
          userId: userId,
        },
      });

      if (getRekening && getRekening.vendorPaymentType !== "default") {
        apiKey = decryptData(getRekening.key1);
      }
    }

    let baseURrl =
      process.env.NODE_ENV === "development"
        ? "https://tripay.co.id/api-sandbox/merchant/payment-channel"
        : "https://tripay.co.id/api/merchant/payment-channel";

    const getList = await axios.get(baseURrl, {
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (getList.data.success) {
      const groupedData = getList.data.data.reduce((acc, curr) => {
        const key = curr.group;
        if (!acc[key]) {
          acc[key] = [];
        }
        acc[key].push({
          group: curr.group,
          code: curr.code,
          name: curr.name,
          icon_url: curr.icon_url,
          active: curr.active,
        });
        return acc;
      }, {});

      return res.json({
        success: true,
        data: groupedData,
      });
    } else {
      return res.json({
        success: false,
        message: getList.data.message,
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error?.["response"] ? error.response.data : error.toString(),
    });
  }
};

/**
 * Get available payment channels (banks) for Flip payment gateway
 * Called from frontend to display bank selection options
 */
export const getFlipPaymentChannel = async (req, res) => {
  try {
    const userId = req.query.userId;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: "userId is required",
      });
    }

    const getRekening = await RekeningVendor.findOne({
      where: {
        userId: userId,
      },
    });

    if (!getRekening) {
      return res.status(404).json({
        success: false,
        message: "Payment configuration not found",
      });
    }

    // Only return data if vendor uses Flip payment gateway
    if (getRekening.vendorPaymentType !== "default") {
      return res.json({
        success: false,
        message: "This vendor does not use Flip payment gateway",
      });
    }

    const result = await getFlipBankList({
      key1: process.env.SECRET_FLIP_KEY,
    });
    console.log(result, "ini result");
    if (result.success) {
      return res.json({
        success: true,
        data: result.data,
        getBanks: result.getBanks,
      });
    } else {
      return res.json({
        success: false,
        message: result.message || "Failed to fetch bank list",
      });
    }
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error?.["response"] ? error.response.data : error.toString(),
    });
  }
};

export const createInvoice = async (req, res) => {
  try {
    const getMember = await Member.findOne({
      where: {
        id: req.memberId,
      },
      include: [
        {
          model: Users,
          required: true,
          attributes: ["id", "name", "email"],
        },
        {
          model: Vendor,
          required: true,
          attributes: ["id", "name", "companyInformationId"],
        },
      ],
    });

    if (!getMember) {
      return res.status(404).json({
        success: false,
        message: "Member tidak ditemukan",
      });
    }

    const getCompany = await CompanyInformation.findByPk(
      getMember.vendor.companyInformationId,
    );

    const getRekening = await RekeningVendor.findOne({
      where: {
        userId: getCompany.userId,
      },
    });

    let adminFee = 3000;
    if (getRekening && getRekening.vendorPaymentType != "default") {
      adminFee = getRekening.customerAdminFee || 0;
    }

    // Fix DateTime logic
    const dt = DateTime.fromISO(req.monthYear).setLocale("id");
    if (!dt.isValid) {
      return res.status(400).json({
        success: false,
        message: "Format tanggal tidak valid",
      });
    }

    const monthYearDb = dt.toFormat("yyyy-MM");
    const monthYearDisplay = dt.toFormat("MMMM yyyy");

    // Check if invoice already exists
    const existingInvoice = await HistoryPayment.findOne({
      where: {
        memberId: getMember.id,
        monthYear: monthYearDb,
      },
    });

    if (existingInvoice) {
      return res.json({
        success: false,
        message: `Tagihan untuk bulan ${monthYearDisplay} sudah ada`,
      });
    }

    // Calculate Tax and Total Amount first
    let totalAmount = parseFloat(getMember.price);
    let taxAmount = 0;
    let historyDetail = [];

    if (getMember.taxable) {
      let harga = parseFloat(getMember.price);
      const getTax = await TaxMasters.findByPk(Number(getMember.taxMasterId));
      if (getTax) {
        const taxRate = getTax.percentage / 100;
        if (getMember.inclusiveTax) {
          const dpp = +(harga / (1 + taxRate)).toFixed(2);
          taxAmount = +(harga - dpp).toFixed(2);
          totalAmount = harga;
        } else {
          taxAmount = +(harga * taxRate).toFixed(2);
          totalAmount = +(harga + taxAmount).toFixed(2);
        }

        historyDetail.push({
          title: getMember.inclusiveTax
            ? `Termasuk PPN (${parseFloat(getTax.percentage)}%)`
            : `PPN (${parseFloat(getTax.percentage)}%)`,
          amount: taxAmount,
          description: getTax.description,
          inclusiveTax: getMember.inclusiveTax,
          showInvoice: true,
        });

        if (getTax.isBhpUso) {
          historyDetail.push({
            title: "Utang BHP",
            amount: +(harga * (getTax.bhpPercentage / 100)).toFixed(2),
            description: getTax.description,
            inclusiveTax: false,
            showInvoice: getTax.showBhpUso,
          });

          historyDetail.push({
            title: "Utang USO",
            amount: +(harga * (getTax.usoPercentage / 100)).toFixed(2),
            description: getTax.description,
            inclusiveTax: false,
            showInvoice: getTax.showBhpUso,
          });
        }
      }
    }

    let body = {
      invoiceId: await generateInvoiceIDCustomer(),
      title: `Tagihan Bulan ${monthYearDisplay}`,
      paymentType: "payment_subscription",
      description: `Tagihan Internet ${getMember.user.name}`,
      name: getMember.user.name,
      amount: getMember.price,
      totalAmount,
      memberId: getMember.id,
      vendorId: Number(getMember.vendorId),
      adminFee,
      monthYear: monthYearDb,
      status: "PENDING",
    };

    const newInvoice = await HistoryPayment.create(body);

    if (historyDetail.length > 0) {
      let bodyDetail = historyDetail.map((item) => {
        return { ...item, historyPaymentId: newInvoice.id };
      });
      await HistoryPaymentDetail.bulkCreate(bodyDetail);
    }

    return res.json({
      success: true,
      data: newInvoice,
    });
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return res.json({
      success: false,
      message: error?.["response"] ? error.response.data : error.toString(),
    });
  }
};
