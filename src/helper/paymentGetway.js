import axios from "axios";
import * as Sentry from "@sentry/node";
import {
  decryptData,
  generateInvoiceIDCustomer,
  setExpiresDatePlif,
} from "./HelperAll.js";
import HistoryPayment from "../models/HistoryPayment.js";
import LogActivity from "../models/LogActivity.js";
import RekeningVendor from "../models/RekeningVendor.js";
import Users from "../models/Users.js";
import { Op } from "sequelize";
import { DateTime, Duration } from "luxon";
import crypto from "crypto";
import qs from "qs";
import BussinessHistoryPayment from "../models/BussinessHistoryPayment.js";

export const tripayApiBase = (apiKey) =>
  apiKey && String(apiKey).startsWith("DEV-")
    ? "https://tripay.co.id/api-sandbox"
    : "https://tripay.co.id/api";

export const resolveTripayCredentials = async (userId) => {
  let own = null;
  if (userId) {
    own = await RekeningVendor.findOne({ where: { userId } });
  }

  let apiKey = own?.key1 ? decryptData(own.key1) : null;
  let privateKey = own?.key2 ? decryptData(own.key2) : null;
  let merchantCode = own?.tripayMerchantCode || null;

  // Fallback ke kredensial akun ISP (pengaturan pembayaran utama)
  if (!apiKey || !privateKey || !merchantCode) {
    const ispUsers = await Users.findAll({
      where: { role: "isp" },
      attributes: ["id"],
      raw: true,
    });
    const ids = ispUsers.map((u) => u.id);
    if (ids.length) {
      const owner = await RekeningVendor.findOne({
        where: { userId: { [Op.in]: ids }, key1: { [Op.ne]: null } },
        order: [["updatedAt", "DESC"]],
      });
      if (owner) {
        apiKey = apiKey || (owner.key1 ? decryptData(owner.key1) : null);
        privateKey = privateKey || (owner.key2 ? decryptData(owner.key2) : null);
        merchantCode = merchantCode || owner.tripayMerchantCode || null;
      }
    }
  }

  return { apiKey, privateKey, merchantCode };
};

export const getTripayChannels = async (apiKey = null) => {
  try {
    if (!apiKey) {
      return {
        success: false,
        message: "API Key Tripay belum diatur di Pengaturan Pembayaran.",
      };
    }
    const channelUrl = `${tripayApiBase(apiKey)}/merchant/payment-channel`;

    const response = await axios.get(channelUrl, {
      headers: { Authorization: `Bearer ${apiKey}` },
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
    const message =
      error?.response?.data?.message || error.message || "Gagal mengambil data channel Tripay";
    console.error("Error fetching Tripay channels:", message);
    return { success: false, message };
  }
};

export const setPaymentStepDirectApi = async (req) => {
  try {
    const { members, akhirBulan, amount, history, paymentMethod, vendor } = req;

    const { apiKey, privateKey, merchantCode } = await resolveTripayCredentials(
      vendor?.userId,
    );
    if (!apiKey || !privateKey || !merchantCode) {
      return {
        success: false,
        message: "Kredensial Tripay belum diatur di Pengaturan Pembayaran.",
      };
    }

    // Append method to merchantRef agar tiap metode punya ref unik
    const merchantRef = `${history.invoiceId}-${paymentMethod || "QRIS"}`;

    let output = {
      success: false,
      paymentUrl: null,
      data: null,
    };

    // ====== STEP 1: Cek apakah transaksi sudah pernah dibuat di Tripay ======
    let detailUrl = `${tripayApiBase(apiKey)}/transaction/detail`;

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
    let createUrl = `${tripayApiBase(apiKey)}/transaction/create`;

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
      return_url: `${req.origin || "https://billing.mybridge.co.id"}/member_payment?code=${history.invoiceId}`,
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

export const setPaymentTripay = async (req) => {
  try {
    const { vendor, members, amount, akhirBulan, history, paymentMethod } = req;

    const { apiKey: apiToken, privateKey, merchantCode } =
      await resolveTripayCredentials(vendor?.userId);
    if (!apiToken || !privateKey || !merchantCode) {
      return {
        success: false,
        message: "Kredensial Tripay belum diatur di Pengaturan Pembayaran.",
      };
    }
    // Append method to merchantRef to allow changing payment method for same invoice
    let merchantRef = `${history.invoiceId}-${paymentMethod}`;

    let output = {
      success: false,
    };

    // ====== STEP 1: Cek apakah transaksi untuk metode ini sudah pernah dibuat di Tripay ======
    let detailUrl = `${tripayApiBase(apiToken)}/transaction/detail`;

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
    let createUrl = `${tripayApiBase(apiToken)}/transaction/create`;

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

    const { apiKey, privateKey, merchantCode } = await resolveTripayCredentials(
      user?.id,
    );
    if (!apiKey || !privateKey || !merchantCode) {
      return {
        success: false,
        message: "Kredensial Tripay belum diatur di Pengaturan Pembayaran.",
      };
    }

    let baseURrl = `${tripayApiBase(apiKey)}/transaction/create`;

    // ====== STEP 1: Hitung Biaya Admin Secara Dinamis (Agar Ditanggung User) ======
    let finalAmount = baseAmount;
    let gatewayFee = 0;
    try {
      let channelUrl = `${tripayApiBase(apiKey)}/merchant/payment-channel`;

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
          name: title || "Pembelian Paket platform",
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
