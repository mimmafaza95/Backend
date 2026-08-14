import * as Sentry from "@sentry/node";
import HistoryPayment from "../../models/HistoryPayment.js";
import { DateTime } from "luxon";
import { Op } from "sequelize";
import db from "../../config/database.js";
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
import VendorBilling from "../../models/VendorBilling.js";
import { calculateInvoiceDiscount } from "../../helper/InvoiceDiscountHelper.js";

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
          attributes: ["id", "name", "vendorLogo", "email", "userId"],
        },
      },
      order: [["createdAt", "DESC"]],
    });

    const getMember = await Member.findOne({
      where: {
        id: Number(req.memberId),
      },
      attributes: ["memberType", "vendorId"],
    });

    const getRekening = await RekeningVendor.findOne({
      where: {
        userId: billings?.member?.vendor?.userId || 0,
      },
    });

    if (billings && billings.status === "PENDING") {
      const policy = getRekening?.feePolicy || "full";
      const cap = parseFloat(getRekening?.customerAdminFee || 0);
      const gFee = parseFloat(billings.gatewayFee || 0);

      const isManual = billings.paymentMethod 
        ? billings.paymentMethod.startsWith("MANUAL_") 
        : (parseFloat(billings.uniqueCode || 0) > 0);

      // Legacy split for manual payments
      if (billings.uniqueCode === 0 && isManual && billings.adminFee > 0 && billings.adminFee < 1000) {
          billings.setDataValue("uniqueCode", billings.adminFee);
          billings.adminFee = 0;
      }

      let realAdminFee = 0;
      if (policy === "free" || isManual) {
        realAdminFee = isManual ? (billings.adminFee || 0) : 0;
      } else if (policy === "subsidi") {
        // Jika sudah ada link pembayaran, hitung selisihnya
        // Jika belum ada link, anggap cap (Preview)
        realAdminFee = billings.paymentUrl ? Math.max(0, gFee - cap) : cap;
      } else {
        // Full: Ambil yang ada di DB (atau gFee jika sudah ada)
        realAdminFee = billings.paymentUrl ? gFee || billings.adminFee : cap;
      }

      billings.setDataValue("adminFee", realAdminFee);
      billings.setDataValue(
        "payableAmount",
        parseFloat(billings.totalAmount || 0) + realAdminFee + parseFloat(billings.uniqueCode || 0),
      );
    } else if (billings) {
      billings.setDataValue(
        "payableAmount",
        parseFloat(billings.totalAmount || 0) +
          parseFloat(billings.adminFee || 0) +
          parseFloat(billings.uniqueCode || 0),
      );
    }

    return res.json({
      success: true,
      data: billings,
      memberType: getMember?.memberType,
      policy: getRekening?.feePolicy || "full",
      customerAdminFee: getRekening?.customerAdminFee || 0,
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

    // -----------------------------------------------------------------
    // LOGIKA KEBIJAKAN BIAYA ADMIN (3 KONDISI)
    // -----------------------------------------------------------------
    const policy = getRekeneing.feePolicy || "full";
    const adminFeeCap = parseFloat(getRekeneing.customerAdminFee || 0);
    const isManual = (paymentMethod && paymentMethod.startsWith("MANUAL_"));
    
    // Manual Payment selalu 0 admin fee
    let finalAdminFee = (policy === "free" || isManual) ? 0 : adminFeeCap;
    
    // Jika Bebankan Penuh, fee awalnya 0 (menunggu kalkulasi riil dari gateway).
    if (policy === "full" && !isManual) {
      finalAdminFee = 0;
    }

    const isTripayBased = ["default", "tripay"].includes(
      getRekeneing.vendorPaymentType,
    );
    let actualGatewayFee = 0;
    if (isTripayBased && paymentMethod && !isManual && policy !== "free") {
      try {
        let apiKey =
          getRekeneing.vendorPaymentType === "default"
            ? process.env.API_KEY_TRIPAY
            : decryptData(getRekeneing.key1);

        let channelUrl =
          process.env.NODE_ENV === "development"
            ? "https://tripay.co.id/api-sandbox/merchant/payment-channel"
            : "https://tripay.co.id/api/merchant/payment-channel";

        const channels = await axios.get(channelUrl, {
          headers: { Authorization: `Bearer ${apiKey}`, "Accept-Encoding": "gzip, deflate" },
          timeout: 5000,
        });

        if (channels.data.success) {
          const selectedChannel = channels.data.data.find(
            (c) => c.code === paymentMethod,
          );
          if (selectedChannel && selectedChannel.total_fee) {
            const flat = parseFloat(selectedChannel.total_fee.flat || 0);
            const SETTLEMENT_FEE_PERCENT = parseFloat(process.env.SETTLEMENT_FEE_PERCENT || "0.01");
            const percent = parseFloat(selectedChannel.total_fee.percent || 0) + SETTLEMENT_FEE_PERCENT * 100;
            actualGatewayFee = Math.ceil(
              (history.totalAmount + flat) / (1 - percent / 100) -
                history.totalAmount,
            );

            if (policy === "full") {
              finalAdminFee = actualGatewayFee;
            } else if (policy === "subsidi") {
              // Subsidi: Pelanggan dibebankan sebesar customerAdminFee (adminFeeCap)
              // Namun jika biaya aktual lebih kecil, pelanggan hanya dibebankan sebesar biaya aktual
              finalAdminFee = Math.min(actualGatewayFee, adminFeeCap);
            }
          }
        }
      } catch (e) {
        console.error("Error calculating dynamic fee:", e.message);
      }
    }

    // ✅ Kode Unik hanya berlaku untuk pembayaran MANUAL. 
    // Jika ganti ke Tripay, kode unik harus 0 agar nominal sinkron.
    const activeUniqueCode = (paymentMethod && paymentMethod.startsWith("MANUAL_")) 
      ? parseFloat(history.uniqueCode || 0) 
      : 0;

    const baseAmountBeforeUnique = Math.round(
      parseFloat(history.totalAmount || 0) + parseFloat(finalAdminFee || 0)
    );

    const currentTotalAmount = baseAmountBeforeUnique + activeUniqueCode;

    const parmas = {
      vendor: vendor,
      members: history.member,
      amount: currentTotalAmount,
      akhirBulan: akhirBulan - Number(tglSekarang),
      history: history,
      paymentMethod,
      senderBankType,
      origin: req.headers.origin,
      finalAdminFee: finalAdminFee,
    };
    // return res.json(parmas)
    let response = {
      success: false,
      paymentUrl: null,
    };

    if (history) {
      const payload =
        typeof history.payload === "string"
          ? JSON.parse(history.payload || "{}")
          : history.payload || {};

      // Cek apakah metode yang diminta sama dengan yang sedang aktif DAN nominalnya cocok
      const isSameMethod = paymentMethod === history.paymentMethod;

      // Ambil nominal dari payload gateway sebelumnya (untuk reuse link pembayaran lama jika cocok)
      // Note: tripay payload has 'amount', midtrans 'gross_amount', xendit 'amount'
      const oldAmount = parseFloat(payload.amount || payload.gross_amount || 0);
      const isAmountMatch = currentTotalAmount === oldAmount;

      // Jika metode sama dan nominal cocok, kembalikan data yang ada (Reuse)
      if (history.paymentUrl && isSameMethod && isAmountMatch) {
        response["success"] = true;
        response["paymentUrl"] = history.paymentUrl;
        response["data"] = payload;
        // Reuse manual payment only if amount exists in payload
      } else if (isSameMethod && paymentMethod && paymentMethod.startsWith("MANUAL_") && payload.amount) {
        response["success"] = true;
        response["paymentUrl"] = null;
        // Inject uniqueCode to data for frontend reactive update if it exists in history or payload
        const baseNominal = parseFloat(history.totalAmount || 0);
        const currentUnique = parseFloat(history.uniqueCode || 0);
        const payloadAmount = parseFloat(payload.amount || 0);
        
        // If uniqueCode is missing in DB but present in payload (legacy)
        const finalUnique = currentUnique > 0 ? currentUnique : Math.max(0, payloadAmount - baseNominal);
        payload.uniqueCode = finalUnique;
        
        response["data"] = payload;
      } else {
        // Jika beda metode atau nominal berubah, baru create ke Gateway
        if (paymentMethod && paymentMethod.startsWith("MANUAL_")) {
          // Manual Payment Logic
          let manualConfig = null;
          try {
            manualConfig = typeof getRekeneing.manualPaymentConfig === 'string' ? JSON.parse(getRekeneing.manualPaymentConfig) : getRekeneing.manualPaymentConfig;
          } catch(e) {}
          
          let generatedVa = "";
          let paymentName = "Transfer Manual";
          let bankName = "";
          
          const parts = paymentMethod.split('_'); 
          let subType = parts[2];
          let mId = parts.length === 4 ? parts[3] : parts[2];
          
          let matched = null;
          if (manualConfig && manualConfig.methods) {
              matched = manualConfig.methods.find(m => String(m.id) === String(mId));
              if (matched) {
                  if (matched.type === 'dana') {
                      const noHp = matched.phoneNumber;
                      if (subType === 'DANA') { generatedVa = noHp; paymentName = "DANA App"; bankName = "DANA"; }
                      else if (subType === 'BCA') { generatedVa = `3901${noHp}`; paymentName = "BCA (DANA VA)"; bankName = "BCA"; }
                      else if (subType === 'MANDIRI') { generatedVa = `89508${noHp}`; paymentName = "Mandiri (DANA VA)"; bankName = "Mandiri"; }
                      else if (subType === 'BNI') { generatedVa = `8810${noHp}`; paymentName = "BNI (DANA VA)"; bankName = "BNI"; }
                      else if (subType === 'BRI') { generatedVa = `88810${noHp}`; paymentName = "BRI (DANA VA)"; bankName = "BRI"; }
                  } else {
                      generatedVa = matched.accountNumber;
                      paymentName = `${matched.label || matched.bankName}`;
                      bankName = matched.bankName || matched.label;
                  }
              }
          }

          const accountName = matched ? (matched.accountName || matched.ownerName || matched.accountHolder) : "";
          
          // --- UNIQUE CODE COLLISION CHECK (Always for Manual Payments) ---
          let uniqueCodeAdded = 0;
          let isUnique = false;
          let attempts = 0;
          const maxAttempts = 50;
          let manualAmount = currentTotalAmount;
          const baseAmount = baseAmountBeforeUnique;

          if (paymentMethod && paymentMethod.startsWith("MANUAL_")) {
              while (!isUnique && attempts < maxAttempts) {
                  if (attempts === 0) {
                      // Prioritaskan reuse kode unik yang sudah ada di database (history.uniqueCode)
                      if (history.uniqueCode > 0) {
                          uniqueCodeAdded = parseFloat(history.uniqueCode);
                      } else if (history.paymentMethod && history.paymentMethod.startsWith("MANUAL_") && payload.amount) {
                          // Fallback legacy: hitung dari payload jika field uniqueCode di DB masih 0
                          uniqueCodeAdded = parseFloat(payload.amount) - baseAmount;
                      }
                  }

                  // Jika belum ada kode unik valid atau terjadi tabrakan (attempts > 0), generate baru
                  if (uniqueCodeAdded <= 0 || uniqueCodeAdded > 999 || attempts > 0) {
                      uniqueCodeAdded = Math.floor(Math.random() * 899) + 100;
                  }

                  manualAmount = baseAmount + uniqueCodeAdded;

                  // Check if this total nominal is already used by another PENDING invoice in the SAME VENDOR
                  const checkCollision = await HistoryPayment.findOne({
                      where: {
                          id: { [Op.ne]: history.id },
                          status: 'PENDING',
                          [db.literal('1')]: db.literal(`1 AND totalAmount + adminFee + uniqueCode = ${manualAmount}`)
                      },
                      include: [{
                          model: Member,
                          where: { vendorId: history.member.vendorId },
                          required: true
                      }]
                  });

                  if (!checkCollision) {
                      isUnique = true;
                  } else {
                      attempts++;
                  }
              }
          }

          const resPayload = {
              payment_name: paymentName,
              pay_code: generatedVa,
              account_name: accountName,
              amount: manualAmount,
              uniqueCode: uniqueCodeAdded,
              qr_url: null,
              instructions: [
                  {
                      title: "Cara Pembayaran",
                      steps: [
                          `Buka aplikasi m-banking atau ATM ${bankName || 'bank Anda'}`,
                          `Pilih menu Transfer ke ${paymentName.includes('VA') ? 'Virtual Account' : 'Rekening Bank'}`,
                          `Masukkan nomor tujuan <b>${generatedVa}</b> ${accountName ? `(a.n. ${accountName})` : ''}`,
                          `Masukkan nominal transfer TEPAT sebesar <b>Rp ${manualAmount.toLocaleString('id-ID')}</b> (hingga 3 digit terakhir)`,
                          "Pembayaran akan otomatis diverifikasi oleh sistem dalam 1-5 menit."
                      ]
                  }
              ]
          };
          
          response = {
              success: true,
              paymentUrl: null,
              data: resPayload
          };
          
          await HistoryPayment.update(
            {
              adminFee: finalAdminFee,
              uniqueCode: uniqueCodeAdded,
              gatewayFee: actualGatewayFee,
              paymentMethod: paymentMethod,
              payload: JSON.stringify(resPayload)
            },
            {
              where: { id: history.id },
            },
          );

        } else {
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
  
          // Update HistoryPayment with new details if a new payment was initiated
          if (response.success) {
            await HistoryPayment.update(
              {
                adminFee: finalAdminFee,
                gatewayFee: actualGatewayFee,
                paymentMethod: paymentMethod,
                uniqueCode: 0, // Reset kode unik jika pindah dari manual ke gateway
              },
              {
                where: { id: history.id },
              },
            );
          }
        }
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
    let getRekening = null;

    if (userId) {
      getRekening = await RekeningVendor.findOne({
        where: {
          userId: userId,
        },
      });

      const activeGateway = req.query.gateway || getRekening?.vendorPaymentType;

      if (getRekening && activeGateway && activeGateway !== "default") {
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
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (getList.data.success) {
      const groupedData = getList.data.data.reduce((acc, curr) => {
        // Filter based on vendor selection (unless it's for vendor settings)
        // Filter based on vendor selection (unless it's for vendor settings)
        if (
          !req.query.forSetting &&
          getRekening &&
          getRekening.paymentMethodSelected &&
          getRekening.paymentMethodSelected !== "" &&
          getRekening.paymentMethodSelected !== "[]" &&
          getRekening.paymentMethodSelected !== "null"
        ) {
          let selected = [];
          try {
            selected = JSON.parse(getRekening.paymentMethodSelected);
          } catch (e) {
            selected = getRekening.paymentMethodSelected.split(",");
          }

          // Filter out empty strings/nulls and only filter if there are valid codes
          selected = Array.isArray(selected)
            ? selected.filter((code) => code && code.trim() !== "")
            : [];

          if (selected.length > 0) {
            if (!selected.includes(curr.code)) {
              return acc;
            }
          }
        }

        const SETTLEMENT_FEE_PERCENT = parseFloat(process.env.SETTLEMENT_FEE_PERCENT || "0.01");
        const adjustedFee = curr.total_fee ? {
          flat: curr.total_fee.flat || 0,
          percent: (parseFloat(curr.total_fee.percent || 0) + SETTLEMENT_FEE_PERCENT * 100).toString(),
        } : curr.total_fee;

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
          fee_customer: curr.fee_customer,
          total_fee: adjustedFee,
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

    // Only return data if vendor uses Flip payment gateway (unless for settings)
    if (!req.query.forSetting && getRekening.vendorPaymentType !== "default") {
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
      let filteredData = result.data;
      if (
        !req.query.forSetting &&
        getRekening &&
        getRekening.paymentMethodSelected
      ) {
        let selected = [];
        try {
          selected = JSON.parse(getRekening.paymentMethodSelected);
        } catch (e) {
          selected = getRekening.paymentMethodSelected
            ? getRekening.paymentMethodSelected.split(",")
            : [];
        }

        // Filter out empty strings/nulls
        selected = Array.isArray(selected)
          ? selected.filter((code) => code && code.trim() !== "")
          : [];

        if (selected.length > 0) {
          if (Array.isArray(result.data)) {
            filteredData = result.data.filter((item) =>
              selected.includes(item.bank_code),
            );
          } else {
            // result.data is groupedBanks (Object: Category -> Banks)
            const newGrouped = {};
            Object.keys(result.data).forEach((group) => {
              const filteredGroup = result.data[group].filter((bank) =>
                selected.includes(bank.code),
              );
              if (filteredGroup.length > 0) {
                newGrouped[group] = filteredGroup;
              }
            });
            filteredData = newGrouped;
          }
        }
      }

      return res.json({
        success: true,
        data: filteredData,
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

    const getBilling = await VendorBilling.findOne({
      where: { userId: getCompany.userId },
      attributes: ["isUniqueCode", "uniqueCodeMode"],
    });

    let initialAdminFee = 0; // Admin fee 0 dulu sesuai request

    // Use current month
    const dt = DateTime.now().setZone("Asia/Jakarta").setLocale("id");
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

    // Calculate Discount, Tax and Total Amount
    const basePrice = parseFloat(getMember.price || 0);
    const discountCalc = await calculateInvoiceDiscount(getMember, basePrice, monthYearDb);

    let priceAfterDiscount = basePrice - discountCalc.discountAmount;
    if (priceAfterDiscount < 0) priceAfterDiscount = 0;

    let totalAmountBase = priceAfterDiscount;
    let taxAmount = 0;
    let historyDetail = [];
    if (discountCalc.detail) historyDetail.push(discountCalc.detail);

    if (getMember.taxable) {
      const getTax = await TaxMasters.findByPk(Number(getMember.taxMasterId));
      if (getTax) {
        const taxRate = getTax.percentage / 100;
        if (getMember.inclusiveTax) {
          const dpp = +(priceAfterDiscount / (1 + taxRate)).toFixed(2);
          taxAmount = +(priceAfterDiscount - dpp).toFixed(2);
        } else {
          taxAmount = +(priceAfterDiscount * taxRate).toFixed(2);
          totalAmountBase = +(priceAfterDiscount + taxAmount).toFixed(2);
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
            amount: +(priceAfterDiscount * (getTax.bhpPercentage / 100)).toFixed(2),
            description: getTax.description,
            inclusiveTax: false,
            showInvoice: getTax.showBhpUso,
          });

          historyDetail.push({
            title: "Utang USO",
            amount: +(priceAfterDiscount * (getTax.usoPercentage / 100)).toFixed(2),
            description: getTax.description,
            inclusiveTax: false,
            showInvoice: getTax.showBhpUso,
          });
        }
      }
    }

    // --- UNIQUE CODE GENERATION ---
    let initialUniqueCode = 0;

    if (getBilling?.isUniqueCode) {
      if (getBilling?.uniqueCodeMode === "fixed") {
        initialUniqueCode = getMember.uniqueCodes || 0;
      } else {
        const finalBaseNominal = totalAmountBase;
        let isUnique = false;
        let attempts = 0;
        const maxAttempts = 50;
        while (!isUnique && attempts < maxAttempts) {
          const uniqueCodeVal = Math.floor(Math.random() * 899) + 100;

          const collision = await HistoryPayment.findOne({
            where: {
              status: "PENDING",
              [db.literal("1")]: db.literal(
                `1 AND totalAmount + adminFee + uniqueCode = ${finalBaseNominal + initialAdminFee + uniqueCodeVal}`,
              ),
            },
            include: [
              {
                model: Member,
                where: { vendorId: getMember.vendorId },
                required: true,
              },
            ],
          });

          if (!collision) {
            initialUniqueCode = uniqueCodeVal;
            isUnique = true;
          }
          attempts++;
        }
      }
    }

    let body = {
      invoiceId: await generateInvoiceIDCustomer(),
      title: `Tagihan Bulan ${monthYearDisplay}`,
      paymentType: "payment_subscription",
      description: `Tagihan Internet ${getMember.user.name}`,
      name: getMember.user.name,
      amount: parseFloat(getMember.price || 0), // harga dasar
      totalAmount: totalAmountBase, // harga hasil kalkulasi (pajak/diskon)
      memberId: getMember.id,
      vendorId: Number(getMember.vendorId),
      adminFee: initialAdminFee,
      uniqueCode: initialUniqueCode,
      discountMasterId: discountCalc.discount?.id ?? null,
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

export const proxyDownloadQRIS = async (req, res) => {
  try {
    const { url } = req.query;
    if (!url) return res.status(400).send("URL is required");

    const response = await axios.get(url, { responseType: "arraybuffer" });
    const contentType = response.headers["content-type"];

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", 'attachment; filename="qris.png"');
    return res.send(Buffer.from(response.data));
  } catch (error) {
    console.error("Proxy Error:", error);
    return res.status(500).send("Failed to proxy image");
  }
};
