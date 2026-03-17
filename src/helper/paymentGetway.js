import axios from "axios";
import * as Sentry from "@sentry/node";
import {
  decryptData,
  generateInvoiceIDCustomer,
  setExpiresDatePlif,
} from "./HelperAll.js";
import HistoryPayment from "../models/HistoryPayment.js";
import LogActivity from "../models/LogActivity.js";
import { DateTime, Duration } from "luxon";
import crypto from "crypto";
import qs from "qs";
import BussinessHistoryPayment from "../models/BussinessHistoryPayment.js";

export const getBalanceFlip = async (vendor) => {
  let baseURrl =
    process.env.NODE_ENV == "development"
      ? "https://bigflip.id/big_sandbox_api/v2/general/balance"
      : "https://bigflip.id/api/v2/general/balance";

  const btoaEncode = btoa(`${decryptData(vendor.key1)}:`);
  const config = {
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + btoaEncode,
    },
  };
  try {
    const getBalances = await axios.get(baseURrl, config);
    return {
      success: true,
      data: getBalances.data["balance"],
    };
  } catch (error) {
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.toString(),
    };
  }
};

export const getBalanceMidtrans = async (vendor) => {
  let baseURrl = "https://app.midtrans.com/v1/balance";

  const btoaEncode = btoa(`Mid-server-REDACTED:`);
  try {
    const getBalances = await axios.get(baseURrl, {
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Basic ${btoaEncode}`,
      },
    });
    return {
      success: true,
      data: getBalances.data,
    };
  } catch (error) {
    console.log(error);
    // Sentry.captureException(error?.['response'] ? JSON.stringify(error.response.data) : error)
    return {
      success: false,
      message: error.toString(),
    };
  }
};

export const getBalanceXendit = async (vendor) => {
  let baseURrl = "https://api.xendit.co/balance";
  const btoaEncode = btoa(`${decryptData(vendor.key1)}:`);
  try {
    const getBalances = await axios.get(baseURrl, {
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Basic ${btoaEncode}`,
      },
    });
    return {
      success: true,
      data: getBalances.data["balance"],
    };
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.toString(),
    };
  }
};

/**
 * Get list of available banks from Flip API
 * @param {Object} vendor - Vendor object containing API keys
 * @returns {Object} - { success: boolean, data: Array of banks }
 */
export const getFlipBankList = async (vendor) => {
  let baseUrl =
    process.env.NODE_ENV == "development"
      ? "https://bigflip.id/big_sandbox_api/v2/general/banks"
      : "https://bigflip.id/api/v2/general/banks";

  const btoaEncode = btoa(`${decryptData(vendor.key1)}:`);
  const config = {
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + btoaEncode,
    },
  };

  // Bank icon mapping using reliable sources (no CORS issues)
  const bankIconMap = {
    bca: "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5c/Bank_Central_Asia.svg/200px-Bank_Central_Asia.svg.png",
    bni: "https://wiku.app/img/bank/bni.png",
    bri: "https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/BANK_BRI_logo.svg/200px-BANK_BRI_logo.svg.png",
    mandiri:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ad/Bank_Mandiri_logo_2016.svg/200px-Bank_Mandiri_logo_2016.svg.png",
    permata:
      "https://upload.wikimedia.org/wikipedia/id/thumb/e/e5/PermataBank_logo.svg/200px-PermataBank_logo.svg.png",
    cimb: "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9a/CIMB_Niaga_logo.svg/200px-CIMB_Niaga_logo.svg.png",
    bsm: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a0/Bank_Syariah_Indonesia.svg/200px-Bank_Syariah_Indonesia.svg.png",
    muamalat:
      "https://upload.wikimedia.org/wikipedia/id/thumb/d/d5/Logo_Bank_Muamalat.svg/200px-Logo_Bank_Muamalat.svg.png",
    ovo: "https://upload.wikimedia.org/wikipedia/commons/thumb/e/eb/Logo_ovo_purple.svg/200px-Logo_ovo_purple.svg.png",
    dana: "https://upload.wikimedia.org/wikipedia/commons/thumb/7/72/Logo_dana_blue.svg/200px-Logo_dana_blue.svg.png",
    gopay:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Gopay_logo.svg/200px-Gopay_logo.svg.png",
    shopeepay:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/e/eb/ShopeePay_logo.svg/200px-ShopeePay_logo.svg.png",
    linkaja:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/8/85/Logo_LinkAja.svg/200px-Logo_LinkAja.svg.png",
    qris: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a2/Logo_QRIS.svg/200px-Logo_QRIS.svg.png",
  };

  // Fallback to UI Avatars API for banks not in the map
  const getIconUrl = (code, name) => {
    const lowerCode = code?.toLowerCase();
    if (bankIconMap[lowerCode]) {
      return bankIconMap[lowerCode];
    }
    // Fallback to UI Avatars (generates text-based avatar)
    return `https://ui-avatars.com/api/?name=${encodeURIComponent(name || code)}&background=6366f1&color=fff&size=100&font-size=0.4&bold=true`;
  };

  try {
    const getBanks = await axios.get(baseUrl, config);

    // Filter only banks that can receive payment (for Virtual Account)
    const availableBanks = getBanks.data.filter(
      (bank) => bank.status === "OPERATIONAL" || bank.status === "DISTURBED",
    );

    // Group banks by type for better UX
    const groupedBanks = {
      "Virtual Account": availableBanks
        .filter((bank) =>
          ["bni", "bri", "permata"].includes(bank.bank_code?.toLowerCase()),
        )
        .map((bank) => ({
          code: bank.bank_code,
          name: bank.name,
          status: bank.status,
          icon_url: getIconUrl(bank.bank_code, bank.name),
        })),
      // "E-Wallet": [
      //   {
      //     code: "ovo",
      //     name: "OVO",
      //     status: "OPERATIONAL",
      //     icon_url: getIconUrl("ovo", "OVO"),
      //   },
      //   {
      //     code: "dana",
      //     name: "DANA",
      //     status: "OPERATIONAL",
      //     icon_url: getIconUrl("dana", "DANA"),
      //   },
      //   {
      //     code: "linkaja",
      //     name: "LinkAja",
      //     status: "OPERATIONAL",
      //     icon_url: getIconUrl("linkaja", "LinkAja"),
      //   },
      //   {
      //     code: "shopeepay",
      //     name: "ShopeePay",
      //     status: "OPERATIONAL",
      //     icon_url: getIconUrl("shopeepay", "ShopeePay"),
      //   },
      // ],
      QRIS: [
        {
          code: "qris",
          name: "QRIS",
          status: "OPERATIONAL",
          icon_url: getIconUrl("qris", "QRIS"),
        },
      ],
    };

    return {
      success: true,
      data: groupedBanks,
      rawData: availableBanks,
    };
  } catch (error) {
    console.log("Error fetching Flip banks:", error?.response?.data || error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error?.response?.data?.message || error.toString(),
    };
  }
};

export const getTripayChannels = async (apiKey = null) => {
  try {
    const key = apiKey || process.env.API_KEY_TRIPAY;
    const channelUrl = process.env.NODE_ENV === "development"
      ? "https://tripay.co.id/api-sandbox/merchant/payment-channel"
      : "https://tripay.co.id/api/merchant/payment-channel";

    const response = await axios.get(channelUrl, {
      headers: { Authorization: `Bearer ${key}` },
      timeout: 5000,
    });

    if (response.data.success) {
      // Filter only active channels
      return {
        success: true,
        data: response.data.data.filter(c => c.active)
      };
    }
    return { success: false, message: response.data.message };
  } catch (error) {
    console.error("Error fetching Tripay channels:", error.message);
    return { success: false, message: error.message };
  }
};

export const setPaymentDefault = async (req) => {
  try {
    const { members, akhirBulan, amount, history, paymentMethod } = req;

    const apiKey = process.env.API_KEY_TRIPAY;
    const privateKey = process.env.PRIVAT_KEY_TRIPAY;
    const merchantCode = process.env.TRIPAY_MERCHANT_CODE;

    let baseURrl =
      process.env.NODE_ENV === "development"
        ? "https://tripay.co.id/api-sandbox/transaction/create"
        : "https://tripay.co.id/api/transaction/create";

    let isSame = false;
    if (akhirBulan == 0) {
      isSame = true;
    }

    let expiryTimestamp = Math.floor(
      DateTime.now()
        .setZone("Asia/Jakarta")
        .plus({ days: isSame ? 30 : akhirBulan || 1 })
        .toSeconds(),
    );

    const merchantRef = history.invoiceId;
    const signature = crypto
      .createHmac("sha256", privateKey)
      .update(merchantCode + merchantRef + amount)
      .digest("hex");

    const payload = {
      method: paymentMethod || "QRIS", // Default to QRIS if no method provided
      merchant_ref: merchantRef,
      amount: amount,
      customer_name: members.user.name,
      customer_email: members.user.email,
      customer_phone: (members.whatsappNo || "").replace(/[^0-9]/g, ""),
      order_items: [
        {
          sku: "BILL-" + history.invoiceId,
          name: history.title || "Pembayaran Tagihan",
          price: amount,
          quantity: 1,
        },
      ],
      return_url: `${req.origin || "https://wiku.app"}/member_payment?code=${history.invoiceId}`,
      expired_time: expiryTimestamp,
      signature: signature,
    };

    let output = {
      success: false,
      paymentUrl: null,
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
      output["success"] = true;
      output["paymentUrl"] = response.data.data.checkout_url;
      output["data"] = response.data.data;
    } else {
      output["message"] = response.data.message;
    }

    return output;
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

export const setPaymentStepDirectApi = async (req) => {
  try {
    const { members, akhirBulan, amount, history, paymentMethod } = req;

    const apiKey = process.env.API_KEY_TRIPAY;
    const privateKey = process.env.PRIVAT_KEY_TRIPAY;
    const merchantCode = process.env.TRIPAY_MERCHANT_CODE;

    // Append method to merchantRef agar tiap metode punya ref unik
    const merchantRef = `${history.invoiceId}-${paymentMethod || "QRIS"}`;

    let output = {
      success: false,
      paymentUrl: null,
      data: null,
    };

    // ====== STEP 1: Cek apakah transaksi sudah pernah dibuat di Tripay ======
    let detailUrl =
      process.env.NODE_ENV === "development"
        ? "https://tripay.co.id/api-sandbox/transaction/detail"
        : "https://tripay.co.id/api/transaction/detail";

    try {
      const existingTrx = await axios.get(detailUrl, {
        params: { merchant_ref: merchantRef },
        headers: { Authorization: `Bearer ${apiKey}` },
        timeout: 5000,
      });

      if (
        existingTrx.data.success &&
        existingTrx.data.data &&
        existingTrx.data.data.status === "UNPAID"
      ) {
        const trxData = existingTrx.data.data;
        console.log(
          `[Tripay Default] Reusing existing transaction: ${merchantRef}`,
        );

        await HistoryPayment.update(
          {
            paymentId: trxData.reference,
            paymentUrl: trxData.checkout_url,
            payload: JSON.stringify(trxData),
            paymentMethod: paymentMethod,
            adminFee: req.finalAdminFee || history.adminFee,
          },
          { where: { id: history.id } },
        );

        output["success"] = true;
        output["paymentUrl"] = trxData.checkout_url;
        output["data"] = trxData;
        return output;
      }
    } catch (detailError) {
      console.log(
        `[Tripay Default] No existing transaction for ${merchantRef}, creating new...`,
      );
    }

    // ====== STEP 2: Buat transaksi baru ======
    let createUrl =
      process.env.NODE_ENV === "development"
        ? "https://tripay.co.id/api-sandbox/transaction/create"
        : "https://tripay.co.id/api/transaction/create";

    let isSame = false;
    if (akhirBulan == 0) {
      isSame = true;
    }

    let expiryTimestamp = Math.floor(
      DateTime.now()
        .setZone("Asia/Jakarta")
        .plus({ days: isSame ? 30 : akhirBulan || 1 })
        .toSeconds(),
    );

    const signature = crypto
      .createHmac("sha256", privateKey)
      .update(merchantCode + merchantRef + amount)
      .digest("hex");

    const payload = {
      method: paymentMethod || "QRIS",
      merchant_ref: merchantRef,
      amount: amount,
      customer_name: members.user.name,
      customer_email: members.user.email,
      customer_phone: (members.whatsappNo || "").replace(/[^0-9]/g, ""),
      order_items: [
        {
          sku: "BILL-" + history.invoiceId,
          name: history.title || "Pembayaran Tagihan",
          price: amount,
          quantity: 1,
        },
      ],
      return_url: `${req.origin || "https://wiku.app"}/member_payment?code=${history.invoiceId}`,
      expired_time: expiryTimestamp,
      signature: signature,
    };

    const response = await axios.post(createUrl, payload, {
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
          adminFee: req.finalAdminFee || history.adminFee,
        },
        {
          where: { id: history.id },
        },
      );
      output["success"] = true;
      output["paymentUrl"] = response.data.data.checkout_url;
      output["data"] = response.data.data;
    } else {
      output["message"] = response.data.message;
    }

    return output;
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

export const getPaymentBillById = async (paymentId) => {
  try {
    const output = {
      success: false,
      data: null,
    };

    const btoaEncode = btoa(`${process.env.SECRET_FLIP_KEY}:`);

    let baseURrl =
      process.env.NODE_ENV == "development"
        ? `https://bigflip.id/big_sandbox_api/v2/pwf/${paymentId}/bill`
        : `https://bigflip.id/api/v2/pwf/${paymentId}/bill`;

    let config = {
      method: "GET",
      maxBodyLength: Infinity,
      url: baseURrl,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        Authorization: "Basic " + btoaEncode,
      },
    };

    await axios
      .request(config)
      .then(async (response) => {
        output["success"] = true;
        output["data"] = response.data;
      })
      .catch((error) => {
        output["message"] = error.response
          ? error.response.data
          : error.toString();
      });

    return output;
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.toString(),
    };
  }
};

/**
 * Create payment bill using Flip Payment Widget Flow
 * @param {Object} req - Request object containing vendor, members, amount, etc
 * @param {string} req.paymentMethod - Selected bank code (e.g., 'bca', 'bni', 'mandiri')
 * When paymentMethod is provided, step=3 is used (direct to payment page)
 * When paymentMethod is not provided, step=2 is used (user selects bank on Flip page)
 */
export const setPaymentFlip = async (req) => {
  try {
    const { vendor, members, amount, akhirBulan, history, paymentMethod } = req;
    const apiKey = decryptData(vendor.key1);
    const btoaEncode = btoa(`${apiKey}:`);

    let baseURrl =
      process.env.NODE_ENV == "development"
        ? "https://bigflip.id/big_sandbox_api/v2/pwf/bill"
        : "https://bigflip.id/api/v2/pwf/bill";

    // Build request data
    // If paymentMethod (bank code) is provided, use step 3 (direct to payment)
    // Otherwise use step 2 (user selects payment method on Flip page)
    let requestData = {
      title: history.invoiceId,
      type: "SINGLE",
      step: paymentMethod ? "3" : "2",
      sender_name: members.user.name,
      sender_email: members.user.email,
      amount: amount,
      expired_date: setExpiresDatePlif(akhirBulan),
      is_address_required: 0,
      is_phone_number_required: 0,
      redirect_url: `${req.origin || "https://wiku.app"}/member_payment?code=${history.invoiceId}`,
    };

    // Add sender_bank if payment method is selected
    if (paymentMethod) {
      requestData.sender_bank = paymentMethod;
    }

    let config = {
      method: "POST",
      maxBodyLength: Infinity,
      url: baseURrl,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        Authorization: "Basic " + btoaEncode,
      },
      data: qs.stringify(requestData),
    };

    let output = {
      success: false,
    };

    await axios
      .request(config)
      .then(async (response) => {
        await HistoryPayment.update(
          {
            paymentId: response.data.link_id,
            paymentUrl: "https://" + response.data.link_url,
            payload: JSON.stringify(response.data),
          },
          {
            where: {
              id: history.id,
            },
          },
        );
        output["success"] = true;
        output["paymentUrl"] = "https://" + response.data.link_url;
      })
      .catch(async (error) => {
        Sentry.captureException(
          error?.["response"] ? JSON.stringify(error.response.data) : error,
        );
        console.log(error?.response?.data || error, "error flip");
        await LogActivity.create({
          title: `Membuat Transaksi gagal`,
          method: "POST",
          payload: JSON.stringify({
            historyPaymentId: history.id,
            vendorId: vendor.id,
            paymentMethod: paymentMethod,
            error: error?.response?.data || error.toString(),
          }),
          action: "member_payment_flip",
          userId: vendor.userId,
        });
        output["message"] = error.response
          ? error.response.data
          : error.toString();
      });

    return output;
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.toString(),
    };
  }
};

export const setPaymentMidtrans = async (req) => {
  try {
    const { vendor, members, amount, akhirBulan, history } = req;
    let baseURrl =
      process.env.NODE_ENV == "development"
        ? "https://app.sandbox.midtrans.com/snap/v1/transactions"
        : "https://app.midtrans.com/snap/v1/transactions";

    const dateTime = DateTime.now().setZone("Asia/Jakarta");

    const parameter = {
      transaction_details: {
        order_id: history.invoiceId,
        gross_amount: amount,
      },
      expiry: {
        start_time: dateTime.toFormat("yyyy-MM-dd HH:mm:ss ZZZ"),
        unit: "day",
        duration: Number(akhirBulan),
      },
    };

    let output = {
      success: false,
    };

    const serverKey = decryptData(vendor.key2);
    const btoaEncode = btoa(`${serverKey}:`);
    await axios
      .post(baseURrl, parameter, {
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${btoaEncode}`,
        },
      })
      .then(async (response) => {
        await HistoryPayment.update(
          {
            paymentId: response.data.token,
            paymentUrl: response.data.redirect_url,
            payload: JSON.stringify(response.data),
          },
          {
            where: {
              id: history.id,
            },
          },
        );
        if (response.data?.["redirect_url"]) {
          output["success"] = true;
          output["paymentUrl"] = response.data.redirect_url;
        }
      })
      .catch((error) => {
        Sentry.captureException(
          error?.["response"] ? JSON.stringify(error.response.data) : error,
        );
        console.log(error.response.data, "error midtrans");
        output["message"] = error.response
          ? error.response.data
          : error.toString();
      });
    return output;
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.toString(),
    };
  }
};

export const setPaymentXendit = async (req) => {
  try {
    const { vendor, members, amount, akhirBulan, history } = req;

    let baseURrl = "https://api.xendit.co/v2/invoices";
    const tanggalSekarang = Duration.fromObject({ days: akhirBulan });
    const btoaEncode = btoa(`${decryptData(vendor.key1)}:`);
    const parameter = {
      external_id: history.invoiceId,
      amount: amount,
      description: `Pembayaran bulan ${DateTime.now().setZone("Asia/Jakarta").toLocaleString({ month: "long", year: "numeric" })}`,
      invoice_duration: tanggalSekarang.as("seconds"),
      customer: {
        given_names: members.user.name,
        surname: members.username,
        email: members.user.email,
        mobile_number: members.whatsappNo,
        currency: "IDR",
      },
      success_redirect_url:
        (req.origin || "https://wiku.app") +
        "/member_payment?=code" +
        history.invoiceId,
    };

    let output = {
      success: false,
    };

    await axios
      .post(baseURrl, parameter, {
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${btoaEncode}`,
        },
      })
      .then(async (response) => {
        await HistoryPayment.update(
          {
            paymentId: response.data.id,
            paymentUrl: response.data.invoice_url,
            payload: JSON.stringify({
              id: response.data.id,
              external_id: response.data.external_id,
              amount: response.data.amount,
              invoice_url: response.data.invoice_url,
            }),
          },
          {
            where: {
              id: history.id,
            },
          },
        );
        if (response.data?.["invoice_url"]) {
          output["paymentUrl"] = response.data.invoice_url;
          output["success"] = true;
        }
      })
      .catch((error) => {
        console.log(error);
        Sentry.captureException(
          error?.["response"] ? JSON.stringify(error.response.data) : error,
        );
        output["message"] = error.response
          ? error.response.data
          : error.toString();
      });
    return output;
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.toString(),
    };
  }
};

export const setPaymentTripay = async (req) => {
  try {
    const { vendor, members, amount, akhirBulan, history, paymentMethod } = req;

    let privateKey = `${decryptData(vendor.key2)}`;
    let merchantCode = process.env.TRIPAY_MERCHANT_CODE;
    let apiToken = decryptData(vendor.key1);
    // Append method to merchantRef to allow changing payment method for same invoice
    let merchantRef = `${history.invoiceId}-${paymentMethod}`;

    let output = {
      success: false,
    };

    // ====== STEP 1: Cek apakah transaksi untuk metode ini sudah pernah dibuat di Tripay ======
    let detailUrl =
      process.env.NODE_ENV === "development"
        ? "https://tripay.co.id/api-sandbox/transaction/detail"
        : "https://tripay.co.id/api/transaction/detail";

    try {
      const existingTrx = await axios.get(detailUrl, {
        params: { merchant_ref: merchantRef },
        headers: {
          Authorization: `Bearer ${apiToken}`,
        },
        timeout: 5000,
      });

      // Jika transaksi ditemukan dan masih UNPAID, gunakan ulang
      if (
        existingTrx.data.success &&
        existingTrx.data.data &&
        existingTrx.data.data.status === "UNPAID"
      ) {
        const trxData = existingTrx.data.data;
        console.log(`[Tripay] Reusing existing transaction: ${merchantRef}`);

        // Update HistoryPayment dengan data yang sudah ada
        await HistoryPayment.update(
          {
            paymentId: trxData.reference,
            paymentUrl: trxData.checkout_url,
            payload: JSON.stringify(trxData),
            paymentMethod: paymentMethod,
            adminFee: req.finalAdminFee || history.adminFee,
          },
          {
            where: { id: history.id },
          },
        );

        output["success"] = true;
        output["paymentUrl"] = trxData.checkout_url;
        output["data"] = trxData;
        return output;
      }
    } catch (detailError) {
      // 404 atau error lain = transaksi belum ada, lanjut buat baru
      console.log(
        `[Tripay] No existing transaction for ${merchantRef}, creating new...`,
      );
    }

    // ====== STEP 2: Buat transaksi baru di Tripay ======
    let createUrl =
      process.env.NODE_ENV === "development"
        ? "https://tripay.co.id/api-sandbox/transaction/create"
        : "https://tripay.co.id/api/transaction/create";

    var signature = crypto
      .createHmac("sha256", privateKey)
      .update(merchantCode + merchantRef + amount)
      .digest("hex");

    let exipres = Math.floor(
      DateTime.now()
        .setZone("Asia/Jakarta")
        .plus({ days: akhirBulan || 1 })
        .toSeconds(),
    );

    const parameter = {
      method: paymentMethod,
      merchant_ref: merchantRef,
      amount: amount,
      customer_name: members.user.name,
      customer_email: members.user.email,
      customer_phone: (members.whatsappNo || "").replace(/[^0-9]/g, ""),
      order_items: [
        {
          name: "Langganan Internet",
          price: amount,
          quantity: 1,
        },
      ],
      expired_time: exipres,
      signature: signature,
    };

    await axios
      .post(createUrl, parameter, {
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiToken}`,
        },
      })
      .then(async (response) => {
        if (response.data.success) {
          await HistoryPayment.update(
            {
              paymentId: response.data.data.reference,
              paymentUrl: response.data.data.checkout_url,
              payload: JSON.stringify(response.data.data),
              paymentMethod: paymentMethod,
              adminFee: req.finalAdminFee || history.adminFee,
            },
            {
              where: {
                id: history.id,
              },
            },
          );
          output["success"] = true;
          output["paymentUrl"] = response.data.data.checkout_url;
          output["data"] = response.data.data;
        }
      })
      .catch((error) => {
        console.error(
          "[Tripay] Create error:",
          error?.response?.data || error.message,
        );
        output["message"] = error.response
          ? error.response.data.message
          : error.toString();
      });
    return output;
  } catch (error) {
    console.log(error);
    Sentry.captureException(
      error?.["response"] ? JSON.stringify(error.response.data) : error,
    );
    return {
      success: false,
      message: error.toString(),
    };
  }
};
export const setPaymentTripayBusiness = async (req) => {
  try {
    const { user, amount: baseAmount, history, paymentMethod, title } = req;

    let baseURrl =
      process.env.NODE_ENV === "development"
        ? "https://tripay.co.id/api-sandbox/transaction/create"
        : "https://tripay.co.id/api/transaction/create";

    let apiKey = process.env.API_KEY_TRIPAY;
    let privateKey = process.env.PRIVAT_KEY_TRIPAY;
    let merchantCode = process.env.TRIPAY_MERCHANT_CODE;

    // ====== STEP 1: Hitung Biaya Admin Secara Dinamis (Agar Ditanggung User) ======
    let finalAmount = baseAmount;
    let gatewayFee = 0;
    try {
      let channelUrl =
        process.env.NODE_ENV === "development"
          ? "https://tripay.co.id/api-sandbox/merchant/payment-channel"
          : "https://tripay.co.id/api/merchant/payment-channel";

      const channels = await axios.get(channelUrl, {
        headers: { Authorization: `Bearer ${apiKey}` },
        timeout: 5000,
      });

      if (channels.data.success) {
        const selectedChannel = channels.data.data.find(
          (c) => c.code === paymentMethod,
        );
        if (selectedChannel && selectedChannel.total_fee) {
          const flat = parseFloat(selectedChannel.total_fee.flat || 0);
          const percent = parseFloat(selectedChannel.total_fee.percent || 0);

          // Formula: Total = (Base + Flat) / (1 - Percent)
          // Ini memastikan jumlah yang diterima (Net) tepat sama dengan baseAmount
          const percentDecimal = percent / 100;
          if (percentDecimal < 1) {
            finalAmount = Math.ceil(
              (parseFloat(baseAmount) + flat) / (1 - percentDecimal),
            );
          } else {
            finalAmount = parseFloat(baseAmount) + flat;
          }
          gatewayFee = finalAmount - parseFloat(baseAmount);
        }
      }
    } catch (feeError) {
      console.error(
        "[Tripay Business] Error calculating fee:",
        feeError.message,
      );
      // Fallback ke baseAmount jika gagal ambil fee
    }

    // Append method to merchantRef to allow changing payment method for same invoice
    let merchantRef = `${history.invoiceId}-${paymentMethod}`;

    var signature = crypto
      .createHmac("sha256", privateKey)
      .update(merchantCode + merchantRef + finalAmount)
      .digest("hex");

    let exipres = Math.floor(
      DateTime.now().setZone("Asia/Jakarta").plus({ days: 1 }).toSeconds(),
    );

    const parameter = {
      method: paymentMethod,
      merchant_ref: merchantRef,
      amount: finalAmount,
      customer_name: user.name,
      customer_email: user.email,
      customer_phone: (user.whatsappNo || "081234567890").replace(
        /[^0-9]/g,
        "",
      ),
      order_items: [
        {
          name: title || "Pembelian Paket Wiku",
          price: finalAmount,
          quantity: 1,
        },
      ],
      expired_time: exipres,
      signature: signature,
    };

    let output = {
      success: false,
      data: null,
    };

    const response = await axios.post(baseURrl, parameter, {
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (response.data.success) {
      // Update amount di DB agar sesuai dengan total yang harus dibayar (Base + Fee)
      await BussinessHistoryPayment.update(
        {
          amount: finalAmount,
          paymentId: response.data.data.reference,
          paymentUrl: response.data.data.checkout_url,
          payload: JSON.stringify({
            ...JSON.parse(history.payload || "{}"),
            originalAmount: parseFloat(baseAmount),
            gatewayFee: parseFloat(gatewayFee),
            tripay: response.data.data,
          }),
          paymentMethod: paymentMethod,
        },
        {
          where: {
            id: history.id,
          },
        },
      );
      output["success"] = true;
      output["paymentUrl"] = response.data.data.checkout_url;
      output["data"] = response.data.data;
    } else {
      output["message"] = response.data.message;
    }

    return output;
  } catch (error) {
    console.log(error);
    return {
      success: false,
      message: error.response ? error.response.data.message : error.toString(),
    };
  }
};
