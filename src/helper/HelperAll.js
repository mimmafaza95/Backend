import Member from "../models/Member.js";
import Notification from "../models/Notification.js";
import Package from "../models/Package.js";
import VendorMikrotik from "../models/VendorMikrotik.js";
import VendorSubscription from "../models/VendorSubscription.js";
import { DateTime } from "luxon";
import dotenv from "dotenv";
import crypto from "crypto";
import Vendor from "../models/Vendor.js";
import VendorSmtp from "../models/VendorSmtp.js";
import ChartOfAccount from "../models/ChartOfAccount.js";
import JournalVoucher from "../models/JournalVoucher.js";
import JournalVoucherDetail from "../models/JournalVoucherDetail.js";
import WhatsappModule from "../models/WhatsappModule.js";
import jsdom from "jsdom";
import * as Sentry from "@sentry/node";
import { Op } from "sequelize";
import HistoryPayment from "../models/HistoryPayment.js";
import HistoryPaymentDetail from "../models/HistoryPaymentDetail.js";
import CompanyInformation from "../models/CompanyInformation.js";

dotenv.config();

export const generateRandomString = (length) => {
  const characters = "abcdefghijklmnopqrstuvwxyz";
  let result = "";
  const charactersLength = characters.length;
  for (let i = 0; i < length; i++) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength));
  }
  return result;
};

// function generateRandomString(length) {
//   const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
//   const charactersLength = characters.length;
//   let randomString = '';

//   for (let i = 0; i < length; i++) {
//       const randomIndex = Math.floor(Math.random() * charactersLength);
//       randomString += characters[randomIndex];
//   }

//   return randomString;
// }

export const generateCodeCustomer = (length) => {
  const characters = "1234567890";
  let result = "2238";
  const charactersLength = characters.length;
  for (let i = 0; i < length; i++) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength));
  }
  return result;
};

export const generateCodeOTP = (length) => {
  const characters = "1234567890";
  let result = "";
  const charactersLength = characters.length;
  for (let i = 0; i < length; i++) {
    result += characters.charAt(Math.floor(Math.random() * charactersLength));
  }
  return result;
};

export const setExpiresDatePlif = (req) => {
  let currentDate = DateTime.now()
    .setZone("Asia/Jakarta")
    .plus({ days: req })
    .toFormat("yyyy-MM-dd HH:mm");
  return currentDate;
};

export const parseTypePaymentStatus = (type, request) => {
  if (type === "flip") {
    let dataRequest = JSON.parse(request.data);
    if (
      dataRequest.status == "SUCCESSFUL" ||
      dataRequest.status == "DONE" ||
      dataRequest.status == "INACTIVE"
    ) {
      return "SUCCESS";
    }

    if (dataRequest.status == "CANCELLED") {
      return "CANCEL";
    }
    if (dataRequest.status == "FAILED") {
      return "FAILED";
    }

    if (dataRequest.status == "ACTIVE") {
      return "PENDING";
    }
  }

  if (type === "midtrans") {
    if (request.status_code === "201") {
      return "PENDING";
    }

    if (request.status_code === "200") {
      return "SUCCESS";
    }

    if (request.status_code === "202") {
      return "FAILED";
    }
  }

  if (type === "xendit") {
    if (request.status === "PAID" || request.status === "SETTLED") {
      return "SUCCESS";
    }
    if (request.status === "UNPAID" || request.status === "PENDING") {
      return "PENDING";
    }
    if (request.status === "EXPIRED") {
      return "FAILED";
    }
  }

  if (type === "tripay") {
    if (request.status === "PAID") {
      return "SUCCESS";
    }

    if (request.status === "UNPAID") {
      return "PENDING";
    }

    if (request.status === "EXPIRED" || request.status === "FAILED") {
      return "FAILED";
    }
  }

  return null;
};

export const sendNotification = async (req) => {
  const { title, description, slug, payload, userId, route } = req;
  try {
    await Notification.create({
      title: title,
      description: description,
      slug: slug,
      payload: payload,
      route: route,
      userId: userId,
    });

    return {
      success: true,
      message: "Notifikasi berhasil di kirim",
    };
  } catch (error) {
    console.log(error);
    return error.toString();
  }
};

export const generateJournalNumber = () => {
  return Math.floor(10000000 + Math.random() * 9000000000).toString();
};

export const generateInvoiceID = () => {
  const timestamp = Date.now(); // Dapatkan timestamp saat ini
  return `INV-PCG-${timestamp}`;
};

export const generateInvoiceIDCustomer = async () => {
  return `INV-${Math.floor(10000000 + Math.random() * 90000000000).toString()}`;
};

export const generateInvoiceVendor = () => {
  return Math.floor(10000000 + Math.random() * 9000000000).toString();
};

export const generateRandomNumber = () => {
  const randomNumber = Math.floor(100000 + Math.random() * 90000000);
  return randomNumber.toString();
};

export const cekPackagesVendors = async (req) => {
  try {
    const { userId, name } = req;
    const getPackages = await VendorSubscription.findOne({
      where: {
        userId: userId,
      },
      include: {
        model: Package,
      },
      raw: true,
      nest: true,
    });

    if (name === "router") {
      const getRouter = await VendorMikrotik.count({
        where: {
          userId: userId,
        },
      });

      if (getRouter > 0 && getRouter >= Number(getPackages.maxRouter)) {
        return {
          success: false,
          message: `Maksimal konfigurasi anda adalah ${getPackages.maxRouter}. tingkatkan paket anda untuk menambahkan data konfigurasi`,
        };
      }
    }

    if (name === "member_cerate") {
      const getMember = await Member.count({
        include: {
          model: Vendor,
          where: {
            userId: userId,
          },
        },
      });
      // etPackages.maxCustomer
      if (getMember > 0 && getMember >= getPackages.maxCustomer) {
        return {
          success: false,
          message: `Maksimal pelanggan anda adalah ${getPackages.maxCustomer}. tingkatkan paket anda untuk menambahkan data pelanggan`,
        };
      }

      if (req.useRadius && getPackages.accessRadius == 0) {
        return {
          success: false,
          message: `Anda tidak memiliki hak akses server radius.`,
        };
      }
    }

    if (name === "smtp_cerate") {
      const getSmtp = await VendorSmtp.count({
        where: {
          userId: userId,
        },
      });
      // etPackages.maxCustomer
      if (getSmtp > 0 && getSmtp >= getPackages.maxSmtp) {
        return {
          success: false,
          message: `Maksimal SMTP anda adalah ${getPackages.maxSmtp}. tingkatkan paket anda untuk menambahkan data SMTP`,
        };
      }
    }

    if (name === "device_cerate") {
      const getDevice = await WhatsappModule.count({
        where: {
          userId: userId,
        },
      });
      // etPackages.maxCustomer
      if (getDevice > 0 && getDevice >= getPackages.maxDevice) {
        return {
          success: false,
          message: `Maksimal Device anda adalah ${getPackages.maxDevice}. tingkatkan paket anda untuk menambahkan data Device`,
        };
      }
    }

    return {
      success: true,
      message: "success",
    };
  } catch (error) {
    console.log(error);
    return {
      success: false,
      message: error.toString(),
    };
  }
};

export const getLastDateOfCurrentMonth = () => {
  const lastDateOfMonth = DateTime.now().setZone("Asia/Jakarta").endOf("month");
  return Number(lastDateOfMonth.day);
};

export const parsePaymentId = (from, body) => {
  let outputType = null;
  let paymentId = null;
  let invoiceId = null;
  let paymentMethod = null;
  let bodyRequest = {};
  if (from === "flip") {
    if (body.token !== process.env.API_TOKEN_FLIP) {
      return {
        success: false,
        message: "Forbidden",
      };
    }

    bodyRequest = JSON.parse(body.data);
    paymentId = bodyRequest?.["bill_link_id"] ?? null;
    invoiceId = bodyRequest?.["bill_title"] ?? null;
    paymentMethod = bodyRequest.sender_bank_type;
    if (bodyRequest?.["bill_title"]) {
      if (bodyRequest?.bill_title.includes("INV-PCG")) {
        outputType = "payment_package";
      }
    } else {
      paymentId = bodyRequest.id;
      outputType = "withdraw";
    }
  }

  if (from === "midtrans") {
    paymentId = body?.["transaction_id"];
    invoiceId = body?.["order_id"];
    bodyRequest = body;
    paymentMethod = body?.["payment_type"];
  }

  if (from === "xendit") {
    paymentId = body?.["id"];
    invoiceId = body?.["external_id"];
    bodyRequest = body;
    paymentMethod = body?.["payment_method"];
  }

  if (from === "tripay") {
    paymentId = body?.["reference"];
    let rawRef = body?.["merchant_ref"] || "";
    let method = body?.["payment_method"] || "";
    let methodCode = body?.["payment_method_code"] || "";
    console.log(methodCode, paymentId, rawRef, "paymentId nya");
    // Tripay requires unique merchant_ref per attempt.
    // We append the method as a suffix (e.g., INV-PCG-123-BCAVA).
    // We check both payment_method and payment_method_code to strip the suffix.
    if (methodCode && rawRef.endsWith("-" + methodCode)) {
      invoiceId = rawRef.replace("-" + methodCode, "");
    } else if (method && rawRef.endsWith("-" + method)) {
      invoiceId = rawRef.replace("-" + method, "");
    } else {
      invoiceId = rawRef;
    }
    console.log(invoiceId, "ini dia invoice nya");
    bodyRequest = body;
    paymentMethod = methodCode || method;

    if (invoiceId.includes("INV-PCG")) {
      outputType = "payment_package";
    }

    if (invoiceId.includes("INV-WA")) {
      outputType = "whatsapp_topup";
    }
    if (invoiceId.includes("TOPUP-")) {
      outputType = "balance_topup";
    }
  }

  if (!from) {
    return {
      success: false,
      message: "Forbidden",
    };
  }

  return {
    success: true,
    paymentId: paymentId,
    invoiceId: invoiceId,
    type: outputType,
    paymentMethod: paymentMethod,
    body: bodyRequest,
  };
};

export const getDaysFromUptime = (uptime) => {
  const regex = /(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/;
  const match = uptime.match(regex);

  if (!match) return "Format tidak valid";

  const [, days, hours, minutes, seconds] = match.map(Number);

  const parts = [];
  if (days) parts.push(`${days} hari`);
  if (hours) parts.push(`${hours} jam`);
  if (minutes) parts.push(`${minutes} menit`);
  if (seconds) parts.push(`${seconds} detik`);

  return parts.join(" ");
};

export const convertTimeString = (timeString) => {
  // Dapatkan satuan terakhir (misal: 'h' dari '2h')
  const unit = timeString.slice(-1);
  // Dapatkan angka di depannya (misal: '2' dari '2h')
  const value = timeString.slice(0, -1);

  // Cek unit dan konversi sesuai kebutuhan
  switch (unit) {
    case "h":
      return `${value} jam`;
    case "m":
      return `${value} menit`;
    case "d":
      return `${value} hari`;
    default:
      return null;
  }
};

export const encryptData = (text) => {
  if (text != null && text !== "") {
    let iv = crypto.randomBytes(16);
    let cipher = crypto.createCipheriv(
      "aes-256-cbc",
      Buffer.from(generateEncryptionKey()),
      iv,
    );
    let encrypted = cipher.update(text);
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    return iv.toString("hex") + ":" + encrypted.toString("hex");
  }
  return null;
};

export const decryptData = (text) => {
  if (!text) return null;

  // Cek apakah format valid (mengandung IV dan ciphertext)
  if (!text.includes(":")) {
    // kemungkinan ini bukan hasil enkripsi, jadi langsung return apa adanya
    return text;
  }

  try {
    let textParts = text.split(":");
    let iv = Buffer.from(textParts.shift(), "hex");
    let encryptedText = Buffer.from(textParts.join(":"), "hex");
    let decipher = crypto.createDecipheriv(
      "aes-256-cbc",
      Buffer.from(generateEncryptionKey()),
      iv,
    );
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString();
  } catch (err) {
    console.error("Decrypt error:", err.message, "Data:", text);
    return null;
  }
};

export const encryptSession = (text) => {
  if (!text) return null;

  const iv = crypto.randomBytes(16);
  const key = Buffer.from(generateEncryptionKey());
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);

  let encrypted = cipher.update(text, "utf8");
  encrypted = Buffer.concat([encrypted, cipher.final()]);

  const combined = Buffer.concat([iv, encrypted]);

  return combined.toString("base64url");
};

export const decryptSession = (text) => {
  if (!text) return null;

  try {
    const encryptedData = Buffer.from(text, "base64url");

    const iv = encryptedData.slice(0, 16);
    const encrypted = encryptedData.slice(16);

    const key = Buffer.from(generateEncryptionKey());
    const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);

    let decrypted = decipher.update(encrypted);
    decrypted = Buffer.concat([decrypted, decipher.final()]);

    return decrypted.toString("utf8");
  } catch (err) {
    console.error("DecryptSession error:", err.message);
    return null;
  }
};

function generateEncryptionKey() {
  const keySource = "7h3W0rLd1nY0urH4n";
  const key = crypto
    .createHash("sha256")
    .update(keySource)
    .digest("base64")
    .substr(0, 32); // 32 karakter panjang kunci
  return key;
}

export const paramsLogins = (getMikrotikConfig) => {
  let paramsLogin = {
    host: decryptData(getMikrotikConfig.host),
    user: decryptData(getMikrotikConfig.username),
    password: decryptData(getMikrotikConfig.password),
    logging: true,
    timeout: 30, // Tambah batas waktu timeout menjadi 30 detik
  };
  if (getMikrotikConfig.port) {
    paramsLogin["port"] = decryptData(getMikrotikConfig.port);
  }

  return paramsLogin;
};

export const generateMacAddress = () => {
  const hexDigits = "0123456789ABCDEF";
  let macAddress = "";

  for (let i = 0; i < 6; i++) {
    let byte = "";
    for (let j = 0; j < 2; j++) {
      byte += hexDigits.charAt(Math.floor(Math.random() * hexDigits.length));
    }
    macAddress += byte;
    if (i !== 5) macAddress += ":";
  }

  return macAddress;
};

export const dataPermissionLogin = () => {
  return [
    "vendor_dashboard",
    "vendor_customer_index",
    "vendor_history_payment",
    "whatsapp_bot_index",
    "vendor_package_index",
    "vendor_package_hotspot",
    "vendor_smtp_index",
    "vendor_task_manajement_index",
    "whatsapp_config_index",
    "vendor_odp_index",
    "vendor_router_index",
    "vendor_voucher_index",
    "user_management",
  ];
};

export const createJournalData = async (
  historyPayment,
  vendorId,
  transType,
  coaCash, // contoh: '101'
  coaRevenue, // contoh: '301'
  usedFor = "in",
) => {
  try {
    const vendor = await Vendor.findByPk(vendorId);
    if (!vendor) throw new Error("Vendor not found");

    // =========================
    // 1️⃣ HITUNG ANGKA DASAR & SISI KREDIT (PENDAPATAN)
    // =========================
    let revenueAmount = parseFloat(historyPayment.amount || 0);
    let customerPaidAdminFee = parseFloat(historyPayment.adminFee || 0);

    // Angka pendapatan untuk Voucher harus bersih (2000)
    // Jika data lama masih kotor (amount == totalAmount), kita bersihkan manual
    const isPurchaseVoucher =
      historyPayment.paymentType?.trim() === "purchase_voucher";

    if (isPurchaseVoucher) {
      if (
        parseFloat(historyPayment.amount) ===
        parseFloat(historyPayment.totalAmount)
      ) {
        revenueAmount =
          parseFloat(historyPayment.amount || 0) -
          (historyPayment.gatewayFee || 0);
      } else {
        revenueAmount = parseFloat(historyPayment.amount || 0);
      }
      customerPaidAdminFee = 0; // Bypass admin fee sebagai pendapatan tambahan
    } else if (historyPayment.paymentType?.trim() === "payment_subscription") {
      // revenueAmount harus Gross (sebelum diskon) agar balance saat ada baris Debit Diskon
      let totalDiskon = 0;
      for (const item of historyPayment?.history_payment_details || []) {
        if (item.title?.includes("Diskon")) {
          totalDiskon += Math.abs(parseFloat(item.amount || 0));
        }
      }

      // revenueAmount = 88.800 (Net 86.400 + Diskon 2.400)
      revenueAmount = parseFloat(historyPayment.totalAmount || 0) + totalDiskon;
      customerPaidAdminFee = parseFloat(historyPayment.adminFee || 0);
    }

    const journalDetails = [];

    // 🔹 Pendapatan Admin Fee / Tambahan (Credit) - Jika customer bayar admin extra
    if (customerPaidAdminFee > 0) {
      journalDetails.push({
        accountNo: coaRevenue,
        amountType: "CREDIT",
        amount: customerPaidAdminFee,
      });
    }

    const revenueIndex = 0; // Index akun coaRevenue pertama

    // 🔸 PROSES PAJAK & DISKON (Mempengaruhi Sisi Kredit)
    // Lewat untuk purchase_voucher karena semua angka sudah fix di depan
    for (const item of !isPurchaseVoucher
      ? historyPayment?.history_payment_details || []
      : []) {
      const amount = Number(item.amount);
      if (!amount || amount === 0) continue;

      if (item.title?.includes("PPN")) {
        journalDetails.push({
          accountNo: "202", // Hutang PPN
          amountType: "CREDIT",
          amount: Math.abs(parseFloat(amount)),
        });
        // Selalu potong revenueAmount karena historyPayment.amount sudah termasuk PPN
        journalDetails[revenueIndex].amount -= Math.abs(parseFloat(amount));
      }

      if (item.title?.includes("Diskon")) {
        journalDetails.push({
          accountNo: "423", // Potongan Diskon
          amountType: "DEBIT", // Debit mengurangi Kredit
          amount: Math.abs(parseFloat(amount)),
        });
      }

      // 🔸 BHP
      if (item.title?.includes("BHP")) {
        journalDetails.push(
          {
            accountNo: "5101", // Beban BHP
            amountType: "DEBIT",
            amount,
          },
          {
            accountNo: "2102", // Hutang BHP
            amountType: "CREDIT",
            amount,
          },
        );
      }

      // 🔸 USO
      if (item.title?.includes("USO")) {
        journalDetails.push(
          {
            accountNo: "5102", // Beban USO
            amountType: "DEBIT",
            amount: parseFloat(amount),
          },
          {
            accountNo: "2103", // Hutang USO
            amountType: "CREDIT",
            amount: parseFloat(amount),
          },
        );
      }
    }

    // Hitung Total Kredit (Kewajiban & Pendapatan)
    let totalCreditSide = 0;
    let totalDebitAdjustments = 0;
    journalDetails.forEach((d) => {
      if (d.amountType === "CREDIT") totalCreditSide += d.amount;
      else if (d.amountType === "DEBIT") totalDebitAdjustments += d.amount;
    });

    console.log(journalDetails, "ini detail journal");
    // Total Akhir yang harus dibalance di sisi Debit (Omzet + Fee + PPN - Diskon)
    const targetDebitBalance = totalCreditSide - totalDebitAdjustments;

    // =========================
    // 2️⃣ SUSUN SISI DEBIT (KAS & BEBAN GATEWAY)
    // =========================

    // Deteksi Angka Bersih (Net) yang masuk ke Kas/Saldo Vendor
    let netCashReceived = targetDebitBalance;

    if (isPurchaseVoucher) {
      // Voucher: Kas = amount (2.000) - admin (200) = 1.800
      netCashReceived =
        parseFloat(historyPayment.amount || 0) -
        parseFloat(historyPayment.adminFee || 0);
    } else if (historyPayment.paymentType?.trim() === "payment_subscription") {
      // Subscription: Kas = (totalAmount + adminFee) - gatewayFee
      netCashReceived =
        parseFloat(historyPayment.totalAmount || 0) +
        parseFloat(historyPayment.adminFee || 0) -
        parseFloat(historyPayment.gatewayFee || 0);
    } else {
      // Fallback Umum: Total Bayar - Semua Potongan
      netCashReceived =
        parseFloat(historyPayment.totalAmount || 0) -
        (parseFloat(historyPayment.adminFee || 0) +
          parseFloat(historyPayment.gatewayFee || 0));
    }

    // Beban Total (Wiku Share + Gateway Fee)
    // Dihitung dari: Total Kredit - (Net Kas + Potongan Debit lain seperti Diskon)
    const currentDebitSum = journalDetails
      .filter((d) => d.amountType === "DEBIT")
      .reduce((sum, item) => sum + item.amount, 0);
    const totalCreditSum = journalDetails
      .filter((d) => d.amountType === "CREDIT")
      .reduce((sum, item) => sum + item.amount, 0);

    const totalExpense = Math.max(
      0,
      totalCreditSum - (netCashReceived + currentDebitSum),
    );

    // 🔹 Kas / Bank (Debit)

    journalDetails.push({
      accountNo: coaCash,
      amountType: "DEBIT",
      amount: netCashReceived,
    });

    journalDetails.push({
      accountNo: coaRevenue,
      amountType: "CREDIT",
      amount: revenueAmount,
    });

    // 🔹 Beban Admin Gateway (Debit)
    if (totalExpense > 0) {
      if (historyPayment.paymentType?.trim() === "payment_subscription") {
        const feePelanggan = parseFloat(historyPayment.adminFee || 0);
        const feePerusahaan = totalExpense - feePelanggan;

        // Beban 1: Porsi Pelanggan (3.000)
        if (feePelanggan > 0) {
          journalDetails.push({
            accountNo: "413",
            amountType: "DEBIT",
            amount: feePelanggan,
          });
        }

        // Beban 2: Porsi Perusahaan (Subsidi 500)
        if (feePerusahaan > 0) {
          journalDetails.push({
            accountNo: "414", // COA khusus Beban Subsidi Admin
            amountType: "DEBIT",
            amount: feePerusahaan,
          });
        }
      } else {
        // Tipe lain tetap digabung
        journalDetails.push({
          accountNo: "413",
          amountType: "DEBIT",
          amount: totalExpense,
        });
      }
    }

    // =========================
    // 4️⃣ VALIDASI SEIMBANG
    // =========================

    let totalDebit = 0;
    let totalCredit = 0;

    for (const row of journalDetails) {
      if (row.amountType === "DEBIT") totalDebit += row.amount;
      else totalCredit += row.amount;
    }

    totalDebit = Number(totalDebit.toFixed(2));
    totalCredit = Number(totalCredit.toFixed(2));

    if (totalDebit !== totalCredit) {
      console.log(
        `Journal not balanced. Debit=${totalDebit}, Credit=${totalCredit}`,
      );
      throw new Error(
        `Journal not balanced. Debit=${totalDebit}, Credit=${totalCredit}`,
      );
    }
    console.log(journalDetails, "ini detail journal");
    // =========================
    // 5️⃣ AMBIL COA SEKALI (ANTI N+1)
    // =========================

    const coaNumbers = [...new Set(journalDetails.map((i) => i.accountNo))];
    const coaList = await ChartOfAccount.findAll({
      where: { accountNo: { [Op.in]: coaNumbers } },
    });

    const coaMap = {};
    coaList.forEach((c) => (coaMap[c.accountNo] = c));

    // =========================
    // 6️⃣ CREATE / UPDATE JOURNAL
    // =========================

    const parseType = parseTypeTrans(transType);
    const journalPayload = {
      transactionType: transType,
      transactionTypeName: parseType?.transactionTypeName ?? null,
      referenceTable: "history_payment",
      referenceId: historyPayment.id,
      invoiceId: historyPayment.invoiceId,
      usedFor,
      transDate: DateTime.now().setZone(vendor.timeZone).toFormat("yyyy-MM-dd"),
      totalDebit,
      totalCredit,
      description:
        historyPayment.paymentType == "payment_subscription"
          ? historyPayment.name
          : historyPayment?.description || parseType?.description || null,
      vendorId,
    };

    let journal = await JournalVoucher.findOne({
      where: {
        referenceTable: "history_payment",
        referenceId: historyPayment.id,
      },
    });

    if (!journal) {
      journal = await JournalVoucher.create({
        number: `${transType}-${generateJournalNumber()}`,
        ...journalPayload,
      });
    } else {
      await journal.update(journalPayload);
      await JournalVoucherDetail.destroy({
        where: { journalVoucherId: journal.id },
      });
    }

    // =========================
    // 7️⃣ SIMPAN DETAIL JURNAL
    // =========================

    const detailPayload = journalDetails.map((row) => ({
      journalVoucherId: journal.id,
      chartOfAccountId: coaMap[row.accountNo]?.id,
      amountType: row.amountType,
      debit: row.amountType === "DEBIT" ? row.amount : 0,
      credit: row.amountType === "CREDIT" ? row.amount : 0,
    }));

    if (detailPayload.length > 2) {
      await JournalVoucher.update(
        { journalVersion: true },
        { where: { id: journal.id } },
      );
    }

    await JournalVoucherDetail.bulkCreate(detailPayload);

    return {
      success: true,
      journalId: journal.id,
      totalDebit,
      totalCredit,
    };
  } catch (error) {
    console.log(error);
    return {
      success: false,
      message: error.toString(),
    };
  }
};

function parseTypeTrans(transType) {
  let output = {
    transactionTypeName: null,
    description: null,
  };
  switch (transType) {
    case "CSB":
      output = {
        transactionTypeName: "Customer Subscription",
        description: "Pembayaran Pelanggan",
      };
      break;
    case "VO":
      output = {
        transactionTypeName: "Voucher Online",
        description: "Pembelian Voucher Online",
      };
      break;
    case "VR":
      output = {
        transactionTypeName: "Voucher Reseller",
        description: "Pembayaran Voucher Reseller",
      };
      break;
    case "VG":
      output = {
        transactionTypeName: "Voucher Generator",
        description: "Pembelian Voucher",
      };
      break;
    case "VS":
      output = {
        transactionTypeName: "Vendor Subscription",
        description: "Pembayaran Paket Langganan",
      };
      break;
    case "WD":
      output = {
        transactionTypeName: "Requeset Withdraw",
        description: "Penarikan Dana",
      };
      break;

    default:
      output = null;
      break;
  }

  return output;
}

export const isolateCustomer = async (req) => {
  const {
    clientMikrotik,
    getMember,
    connectionType,
    isolir,
    isDisabled = false,
  } = req;
  try {
    switch (connectionType) {
      case "static": // IP Static
        const getIp = await clientMikrotik.write("/ip/arp/print", [
          `?address=${getMember.username}`,
        ]);

        if (getIp.length > 0) {
          const ipAddress = getIp[0].address;
          const getList = await clientMikrotik.write(
            "/ip/firewall/address-list/print",
            [`?address=${ipAddress}`, `?list=SUSPEND-LIST`],
          );

          if (isolir) {
            // Jika belum ada → tambahkan
            if (getList.length === 0) {
              await clientMikrotik.write("/ip/firewall/address-list/add", [
                `=list=SUSPEND-LIST`,
                `=address=${ipAddress}`,
                `=comment=Auto-Isolir`,
              ]);
            }
          } else {
            // Jika ada → hapus
            if (getList.length > 0) {
              for (let i = 0; i < getList.length; i++) {
                await clientMikrotik.write("/ip/firewall/address-list/remove", [
                  `=.id=${getList[i][".id"]}`,
                ]);
              }
            }
          }
        }

        console.log(getIp, "hasil getIp");
        if (getIp.length > 0) {
          let urlDisable = "/ip/arp/enable";
          if (isDisabled) {
            urlDisable = "/ip/arp/disable";
          }
          const updateDisabled = await clientMikrotik.write(urlDisable, [
            `=numbers=${getIp[0][".id"]}`,
          ]);
        }

        break;

      case "hotspot": // Hotspot
        if (!getMember.useRadius) {
          const getUserHotspot = await clientMikrotik.write(
            "/ip/hotspot/user/print",
            [`?name=${getMember.username}`],
          );

          let dataUpdate = [
            `=numbers=${getUserHotspot.length > 0 ? getUserHotspot[0][".id"] : getMember.hotspotId}`,
            `=mac-address=${generateMacAddress()}`,
          ];

          if (!isolir) {
            dataUpdate[1] = "=mac-address=00:00:00:00:00:00";
          }

          await clientMikrotik.write("/ip/hotspot/user/set", dataUpdate);

          let uriMikrotik = "/ip/hotspot/user/enable";
          if (isDisabled) {
            uriMikrotik = "/ip/hotspot/user/disable";
          }

          if (getUserHotspot.length > 0) {
            await clientMikrotik.write(uriMikrotik, [
              `=numbers=${getUserHotspot.length > 0 ? getUserHotspot[0][".id"] : getMember.hotspotId}`,
            ]);
          }
        }

        await new Promise((resolve) => setTimeout(resolve, 1000));

        const listActive = await clientMikrotik.write(
          "/ip/hotspot/active/print",
          [`?user=${getMember.username}`],
        );

        for (let i = 0; i < listActive.length; i++) {
          if (listActive[i]?.[".id"]) {
            await clientMikrotik.write("/ip/hotspot/active/remove", [
              `=.id=${listActive[i]?.[".id"]}`,
            ]);
          }
        }

        break;

      case "ppoe":
        const getPPPUser = await clientMikrotik.write("/ppp/active/print", [
          `?name=${getMember.username}`,
        ]);

        for (let i = 0; i < getPPPUser.length; i++) {
          const activeId = getPPPUser[i][".id"];
          await clientMikrotik.write("/ppp/active/remove", [
            `=.id=${activeId}`,
          ]);
        }

        const getUser = await clientMikrotik.write("/ppp/secret/print", [
          `?name=${getMember.username}`,
        ]);

        if (!getMember.useRadius && getUser.length > 0) {
          let dataUpdates = [`=numbers=${getUser[0][".id"]}`];

          if (isolir) {
            dataUpdates.push(`=profile=SUSPEND`);
          } else {
            dataUpdates.push(`=profile=${getMember.profile}`);
          }
          await clientMikrotik.write("/ppp/secret/set", dataUpdates);

          let usriMikrotik = "/ppp/secret/enable";
          if (isDisabled) {
            usriMikrotik = "/ppp/secret/disable";
          }

          if (getUser.length > 0) {
            for (let i = 0; i < getUser.length; i++) {
              await clientMikrotik.write(usriMikrotik, [
                `=numbers=${getUser[i][".id"]}`,
              ]);
            }
          } else {
            await clientMikrotik.write(usriMikrotik, [
              `=numbers=${getMember.hotspotId}`,
            ]);
          }
        }
        break;

      default:
        console.log("Invalid connection type specified.");
    }

    return {
      success: true,
    };
  } catch (error) {
    console.error("Failed to isolate customer:", error);
    Sentry.captureException(error);
  }
};

export const deleteUserMikrotik = async (req) => {
  const { clientMikrotik, getMember } = req;
  try {
    if (getMember.memberType == "hotspot") {
      const listActive = await clientMikrotik.write(
        "/ip/hotspot/active/print",
        [`?user=${getMember.username}`],
      );
      for (let i = 0; i < listActive.length; i++) {
        if (listActive[i]?.[".id"]) {
          await clientMikrotik.write("/ip/hotspot/active/remove", [
            `=.id=${listActive[i]?.[".id"]}`,
          ]);
        }
      }

      const getUserHotspot = await clientMikrotik.write(
        "/ip/hotspot/user/print",
        [`?name=${getMember.username}`],
      );
      if (getUserHotspot.length > 0) {
        await clientMikrotik.write("/ip/hotspot/user/remove", [
          `=.id=${getUserHotspot[0][".id"]}`,
        ]);
      }
    }

    if (getMember.memberType == "ppoe") {
      const getPPPUser = await clientMikrotik.write("/ppp/active/print", [
        `?name=${getMember.username}`,
      ]);

      const getUser = await clientMikrotik.write("/ppp/secret/print", [
        `?name=${getMember.username}`,
      ]);

      if (getPPPUser.length > 0) {
        for (let i = 0; i < getPPPUser.length; i++) {
          await clientMikrotik.write("/ppp/active/remove", [
            `=.id=${getPPPUser[i][".id"]}`,
          ]);
        }
      }

      if (getUser.length > 0) {
        await clientMikrotik.write("/ppp/secret/remove", [
          `=.id=${getUser[0][".id"]}`,
        ]);
      }
    }

    return {
      success: true,
      message: "Berhasil di hapus",
    };
  } catch (error) {
    return {
      success: false,
      message: error,
    };
  }
};

export const stripHtml = (html) => {
  if (!html) return "";
  try {
    const dom = new jsdom.JSDOM(html);
    return dom.window.document.body.textContent || "";
  } catch (error) {
    return html;
  }
};

export const generateVoucherReseller = (length, combination, prefix) => {
  const upperCaseLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const lowerCaseLetters = "abcdefghijklmnopqrstuvwxyz";
  const numbers = "0123456789";

  let characters = "";

  // Set character set based on combination
  switch (combination) {
    case 1:
      characters = upperCaseLetters + numbers;
      break;
    case 2:
      characters = lowerCaseLetters + numbers;
      break;
    case 3:
      characters = lowerCaseLetters;
      break;
    case 4:
      characters = upperCaseLetters;
      break;
    case 5:
      characters = numbers;
      break;
    default:
      throw new Error("Invalid combination. Please choose between 1 and 5.");
  }

  let voucher = "";
  if (prefix) {
    voucher += prefix;
  }
  // Generate the voucher with the given length
  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * characters.length);
    voucher += characters[randomIndex];
  }

  return voucher;
};

export const formatUptime = (limit) => {
  if (!limit) return "";

  limit = limit.trim().toLowerCase();

  // Jika sudah format lengkap (misal: 1d 01:00:00 atau 00:30:00)
  const fullFormatRegex = /^(\d+d\s+)?\d{2}:\d{2}:\d{2}$/;
  if (fullFormatRegex.test(limit)) {
    return limit;
  }

  // Jika input hanya HH:MM:SS → valid, return langsung
  const hmsFormat = /^\d{2}:\d{2}:\d{2}$/;
  if (hmsFormat.test(limit)) {
    return limit;
  }

  // Deteksi input dengan 1 parameter waktu saja (1d, 1h, 30m, 45s)
  const shortFormat = /^(\d+)([dhmsw])$/;
  const match = limit.match(shortFormat);

  if (match) {
    const value = parseInt(match[1]);
    const type = match[2];

    switch (type) {
      case "d":
        return `${value}d 00:00:00`;
      case "h":
        return `${value}h`;
      case "m":
        return `00:${value.toString().padStart(2, "0")}:00`;
      case "s":
        return `00:00:${value.toString().padStart(2, "0")}`;
      case "w":
        return `${value}w 00:00:00`;
    }
  }

  return "";
};

export const handleError = (res, error) => {
  console.log(error);

  // Kirim ke Sentry
  try {
    Sentry.captureException(
      error?.response ? JSON.stringify(error.response.data) : error,
    );
  } catch (e) {
    console.log("Sentry error:", e);
  }

  console.log(error?.name);
  // Handle Sequelize Validation Error
  if (
    error?.name === "SequelizeValidationError" ||
    error?.name == "SequelizeUniqueConstraintError"
  ) {
    const validateData = error.errors.map((item) => ({
      message: item.message,
      path: item.path,
    }));

    return res.status(400).json({
      success: false,
      message: "validation_error",
      error: validateData,
    });
  }

  // Default error response
  return res.status(500).json({
    success: false,
    message: error?.message || error.toString(),
  });
};

export const createJournalPaymentSubs = async (
  historyPaymentId,
  coaDebit,
  customTransDate = null,
) => {
  try {
    const historyPayment = await HistoryPayment.findOne({
      where: { id: historyPaymentId },
      include: [{ model: HistoryPaymentDetail }],
    });
    // return historyPayment
    if (!historyPayment)
      return { success: false, message: "HistoryPayment tidak ditemukan" };

    const vendor = await Vendor.findByPk(historyPayment.vendorId);
    if (!vendor) return { success: false, message: "Vendor tidak ditemukan" };
    const getCompany = await CompanyInformation.findByPk(
      vendor.companyInformationId,
    );
    if (!getCompany)
      return { success: false, message: "Company tidak ditemukan" };

    const coaSaldo = coaDebit;
    const coaRevenue = "301";
    const journalDetails = [];

    // ==========================================
    // 1. SISI KREDIT (PENDAPATAN & PAJAK)
    // ==========================================

    // Hitung total dari detail untuk keperluan breakdown
    let totalPPN = 0;
    let totalDiskon = 0;
    historyPayment.history_payment_details?.forEach((item) => {
      const amt = Math.abs(parseFloat(item.amount || 0));
      if (item.title?.includes("PPN")) totalPPN += amt;
      if (item.title?.includes("Diskon")) totalDiskon += amt;
    });

    // Karena totalAmount adalah angka final (Net), maka Omzet murni adalah:
    // Omzet = totalAmount - PPN + Diskon
    let baseRevenue =
      parseFloat(historyPayment.totalAmount || 0) - totalPPN + totalDiskon;

    // A. Pendapatan Utama (Paket)

    // C. Breakdown PPN (Kredit) & Diskon (Debit)
    historyPayment.history_payment_details?.forEach((item) => {
      const amt = Math.abs(parseFloat(item.amount || 0));
      if (!amt) return;

      if (item.title?.includes("PPN")) {
        journalDetails.push({
          accountNo: "202",
          amountType: "CREDIT",
          amount: amt,
        });
      }

      if (item.title?.includes("Diskon")) {
        journalDetails.push({
          accountNo: "423",
          amountType: "DEBIT",
          amount: amt,
        });
      }

      // Beban BHP & USO
      if (item.title?.includes("BHP")) {
        journalDetails.push(
          { accountNo: "5101", amountType: "DEBIT", amount: amt },
          { accountNo: "2102", amountType: "CREDIT", amount: amt },
        );
      }
      if (item.title?.includes("USO")) {
        journalDetails.push(
          { accountNo: "5102", amountType: "DEBIT", amount: amt },
          { accountNo: "2103", amountType: "CREDIT", amount: amt },
        );
      }
    });

    // ==========================================
    // 2. SISI DEBIT (KAS & BEBAN GATEWAY)
    // ==========================================
    const custAdminFee = parseFloat(historyPayment.adminFee || 0);
    const uniqueCode = parseFloat(historyPayment.uniqueCode || 0);
    const realGateFee = parseFloat(historyPayment.gatewayFee || 0);
    // Net Receive = (totalAmount + adminFee + uniqueCode) - gatewayFee
    const netCash =
      parseFloat(historyPayment.totalAmount || 0) + custAdminFee + uniqueCode - realGateFee;

    journalDetails.push({
      accountNo: coaSaldo,
      amountType: "DEBIT",
      amount: Number(netCash.toFixed(2)),
    });

    const totalRevenue = Number((Number(baseRevenue.toFixed(2)) + (custAdminFee || 0) + (uniqueCode || 0)).toFixed(2));

    if (baseRevenue > 0) {
      journalDetails.push({
        accountNo: coaRevenue,
        amountType: "CREDIT",
        amount: totalRevenue,
      });
    }

    // Split Biaya Gateway vs Subsidi Perusahaan
    const feePorsiPelanggan = Math.min(custAdminFee, realGateFee);
    const feePorsiSubsidi = Math.max(0, realGateFee - custAdminFee);

    if (feePorsiPelanggan > 0) {
      journalDetails.push({
        accountNo: "413", // Biaya Admin Pelanggan (Beban Gateway)
        amountType: "DEBIT",
        amount: Number(feePorsiPelanggan.toFixed(2)),
      });
    }

    if (feePorsiSubsidi > 0) {
      journalDetails.push({
        accountNo: "414", // Biaya Admin Perusahaan (Subsidi)
        amountType: "DEBIT",
        amount: Number(feePorsiSubsidi.toFixed(2)),
      });
    }

    // ==========================================
    // 3. VALIDASI BALANCE & MAPPING COA
    // ==========================================

    let totalDebit = 0;
    let totalCredit = 0;
    journalDetails.forEach((row) => {
      if (row.amountType === "DEBIT") totalDebit += row.amount;
      else totalCredit += row.amount;
    });

    totalDebit = Number(totalDebit.toFixed(2));
    totalCredit = Number(totalCredit.toFixed(2));

    if (totalDebit !== totalCredit) {
      throw new Error(
        `Jurnal tidak seimbang. Debit=${totalDebit}, Kredit=${totalCredit}`,
      );
    }

    // Ambil COA IDs
    const coaNumbers = [...new Set(journalDetails.map((i) => i.accountNo))];
    const coaList = await ChartOfAccount.findAll({
      where: { accountNo: { [Op.in]: coaNumbers } },
    });
    const coaMap = {};
    coaList.forEach((c) => (coaMap[c.accountNo] = c));

    for (const row of journalDetails) {
      if (!coaMap[row.accountNo]) {
        throw new Error(
          `Akun COA ${row.accountNo} belum terdaftar di setting vendor ini.`,
        );
      }
    }

    const journalPayload = {
      number: `CSB-${generateJournalNumber()}`,
      transactionType: "CSB",
      transactionTypeName: "Customer Subscription",
      referenceTable: "history_payment",
      referenceId: historyPayment.id,
      invoiceId: historyPayment.invoiceId,
      usedFor: "in",
      transDate: customTransDate
        ? DateTime.fromISO(customTransDate)
            .setZone(getCompany.timeZone)
            .toFormat("yyyy-MM-dd")
        : DateTime.now()
            .setZone(getCompany.timeZone)
            .toFormat("yyyy-MM-dd"),
      totalDebit,
      totalCredit,
      description:
        historyPayment.name ||
        historyPayment.description ||
        "Pembayaran Langganan",
      vendorId: historyPayment.vendorId,
    };

    let cekJournal = await JournalVoucher.findOne({
      where: {
        referenceTable: "history_payment",
        referenceId: historyPayment.id,
      },
    });

    if (!cekJournal) {
      cekJournal = await JournalVoucher.create(journalPayload);
    } else {
      await JournalVoucher.update(journalPayload, {
        where: {
          referenceTable: "history_payment",
          referenceId: historyPayment.id,
        },
      });
    }

    const detailPayload = journalDetails.map((row) => ({
      chartOfAccountId: coaMap[row.accountNo]?.id,
      amountType: row.amountType,
      debit: row.amountType === "DEBIT" ? row.amount : 0,
      credit: row.amountType === "CREDIT" ? row.amount : 0,
      journalVoucherId: cekJournal.id,
      accountNo: row.accountNo,
      accountName: coaMap[row.accountNo]?.accountName,
      accountType: coaMap[row.accountNo]?.accountType,
    }));

    if (detailPayload.length > 2) {
      await JournalVoucher.update(
        {
          journalVersion: true,
        },
        {
          where: {
            id: cekJournal.id,
          },
        },
      );
    }

    if (cekJournal) {
      await JournalVoucherDetail.destroy({
        where: {
          journalVoucherId: cekJournal.id,
        },
      });
    }

    await JournalVoucherDetail.bulkCreate(detailPayload);

    return {
      success: true,
      totalDebit,
      totalCredit,
      journalPayload,
      detailPayload,
    };
  } catch (error) {
    console.log(error);
    return { success: false, message: error.toString() };
  }
};

export const createJournalPaymentVoucher = async (historyPayment) => {
  try {
    const getHistoryPayment = await HistoryPayment.findByPk(historyPayment);
    if (!getHistoryPayment) return;
    // return getHistoryPayment
    const vendor = await Vendor.findByPk(getHistoryPayment.vendorId);
    if (!vendor) return;
    const getCompany = await CompanyInformation.findByPk(
      vendor.companyInformationId,
    );
    if (!getCompany) return;
    let payLoadPayment = JSON.parse(getHistoryPayment.payload);
    const journalPayload = {
      number: `VO-${generateJournalNumber()}`,
      transactionType: "VO",
      transactionTypeName: "Voucher Online",
      referenceTable: "history_payment",
      referenceId: getHistoryPayment.id,
      invoiceId: getHistoryPayment.invoiceId,
      usedFor: "in",
      transDate: DateTime.now()
        .setZone(getCompany.timeZone)
        .toFormat("yyyy-MM-dd"),
      totalDebit: getHistoryPayment.amount,
      totalCredit: getHistoryPayment.amount,
      description: `Pembelian Voucher ${payLoadPayment?.voucherName}`,
      vendorId: getHistoryPayment.vendorId,
    };

    let cekJournal = await JournalVoucher.findOne({
      where: {
        referenceTable: "history_payment",
        referenceId: getHistoryPayment.id,
      },
    });

    if (!cekJournal) {
      cekJournal = await JournalVoucher.create(journalPayload);
    } else {
      await JournalVoucher.update(journalPayload, {
        where: {
          referenceTable: "history_payment",
          referenceId: getHistoryPayment.id,
        },
      });
    }

    const journalDetailPayload = [
      {
        accountNo: "105", // Saldo Wiku
        amountType: "DEBIT",
        amount:
          parseFloat(getHistoryPayment.amount) -
          parseFloat(getHistoryPayment.adminFee || 0),
      },
      {
        accountNo: "303", // Pendapatan Penjualan
        amountType: "CREDIT",
        amount: parseFloat(getHistoryPayment.amount),
      },
      {
        accountNo: "413", // Biaya Admin Pelanggan (Beban Gateway)
        amountType: "DEBIT",
        amount: Number(getHistoryPayment.adminFee || 0),
      },
    ];

    // return journalDetailPayload

    const coaNumbers = [
      ...new Set(journalDetailPayload.map((i) => i.accountNo)),
    ];
    const coaList = await ChartOfAccount.findAll({
      where: { accountNo: { [Op.in]: coaNumbers } },
    });
    const coaMap = {};
    coaList.forEach((c) => (coaMap[c.accountNo] = c));

    for (const row of journalDetailPayload) {
      if (!coaMap[row.accountNo]) {
        throw new Error(
          `Akun COA ${row.accountNo} belum terdaftar di setting vendor ini.`,
        );
      }
    }

    let totalDebit = 0;
    let totalCredit = 0;
    journalDetailPayload.forEach((row) => {
      if (row.amountType === "DEBIT") totalDebit += row.amount;
      else totalCredit += row.amount;
    });

    totalDebit = Number(totalDebit.toFixed(2));
    totalCredit = Number(totalCredit.toFixed(2));
    // return {
    //   journalDetailPayload,
    //   totalDebit,
    //   totalCredit,
    //   amount : getHistoryPayment.amount,
    //   adminFee : getHistoryPayment.adminFee,
    //   gatewayFee : getHistoryPayment.gatewayFee,
    //   totalAmount : getHistoryPayment.totalAmount,
    // };
    if (totalDebit !== totalCredit) {
      throw new Error(
        `Jurnal tidak seimbang. Debit=${totalDebit}, Kredit=${totalCredit}`,
      );
    }

    const detailPayload = journalDetailPayload.map((row) => ({
      chartOfAccountId: coaMap[row.accountNo]?.id,
      amountType: row.amountType,
      debit: row.amountType === "DEBIT" ? row.amount : 0,
      credit: row.amountType === "CREDIT" ? row.amount : 0,
      journalVoucherId: cekJournal.id,
      accountNo: row.accountNo,
      accountName: coaMap[row.accountNo]?.accountName,
      accountType: coaMap[row.accountNo]?.accountType,
    }));

    if (detailPayload.length > 2) {
      await JournalVoucher.update(
        {
          journalVersion: true,
        },
        {
          where: {
            id: cekJournal.id,
          },
        },
      );
    }

    if (cekJournal) {
      await JournalVoucherDetail.destroy({
        where: {
          journalVoucherId: cekJournal.id,
        },
      });
    }

    await JournalVoucherDetail.bulkCreate(detailPayload);

    return {
      journalPayload,
      detailPayload,
    };
  } catch (error) {
    console.log(error);
    return { success: false, message: error.toString() };
  }
};

export const createSettleJournal = async (
  historyPaymentId,
  totalSettle,
  options = {},
) => {
  const { transaction, payment, vendor, company } = options;
  try {
    const hp =
      payment ||
      (await HistoryPayment.findByPk(historyPaymentId, { transaction }));
    if (!hp)
      return { success: false, message: "HistoryPayment tidak ditemukan" };

    const vdr = vendor || (await Vendor.findByPk(hp.vendorId, { transaction }));
    if (!vdr) return { success: false, message: "Vendor tidak ditemukan" };

    const getCompany =
      company ||
      (await CompanyInformation.findByPk(vdr.companyInformationId, {
        transaction,
      }));

    if (!getCompany)
      return { success: false, message: "Company tidak ditemukan" };

    const journal = await JournalVoucher.create(
      {
        number: `STL-${generateJournalNumber()}`,
        transactionType: "STL",
        transactionTypeName: "Settlement Dana",
        referenceTable: "history_payment",
        referenceId: hp.id,
        invoiceId: hp.invoiceId,
        transDate: DateTime.now()
          .setZone(getCompany.timeZone || "Asia/Jakarta")
          .toFormat("yyyy-MM-dd"),
        totalDebit: totalSettle,
        totalCredit: totalSettle,
        description: `Settlement Dana ${hp.invoiceId} dari Pending Balance`,
        vendorId: vdr.id,
        journalVersion: true,
        usedFor: "transfer"
      },
      { transaction },
    );

    const journalDetails = [
      {
        accountNo: "105", // Saldo Utama
        amountType: "DEBIT",
        amount: totalSettle,
      },
      {
        accountNo: "107", // Saldo Tertunda (Gateway)
        amountType: "CREDIT",
        amount: totalSettle,
      },
    ];

    const coaNumbers = ["105", "107"];
    const coaList = await ChartOfAccount.findAll({
      where: { accountNo: { [Op.in]: coaNumbers } },
      transaction,
    });

    const coaMap = {};
    coaList.forEach((c) => (coaMap[c.accountNo] = c));

    const finalDetails = journalDetails.map((item) => ({
      journalVoucherId: journal.id,
      chartOfAccountId: coaMap[item.accountNo].id,
      debit: item.amountType === "DEBIT" ? item.amount : 0,
      credit: item.amountType === "CREDIT" ? item.amount : 0,
      amountType: item.amountType,
      description: `Pencairan dana ${hp.invoiceId}`,
    }));

    await JournalVoucherDetail.bulkCreate(finalDetails, { transaction });

    return { success: true };
  } catch (error) {
    console.error("Error creating settle journal:", error);
    return { success: false, message: error.toString() };
  }
};

/**
 * Handle formatting phone number to WhatsApp format (e.g. 628xxx)
 * @param {string} number 
 * @returns {string}
 */
export const formatWhatsAppNumber = (number) => {
  if (!number) return "";
  // 1. Remove all non-digit characters
  let formatted = String(number).replace(/[^0-9]/g, "");

  // 2. Handle specific prefixes
  if (formatted.startsWith("0")) {
    formatted = "62" + formatted.slice(1);
  }

  return formatted;
};

export const formatPaymentSuccessMessage = (template, member, historyPayment, companyInfo) => {
  if (!template) return "";
  
  const totalAmount = parseFloat(historyPayment.totalAmount || 0) +
    parseFloat(historyPayment.adminFee || 0) +
    parseFloat(historyPayment.uniqueCode || 0);

  const replacements = {
    nama_pelanggan: member.user?.name || member.name,
    id_pelanggan: member.customerCode,
    wilayah: member.vendorRegion?.name || member.vendor_region?.name || "-",
    odp: member.vendor_odp?.name || "-",
    paket: member.vendor_package?.name || "-",
    harga_paket: Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0
    }).format(member.price || 0),
    company_email: companyInfo?.email || "-",
    company_whatsapp: companyInfo?.whatsappNo || "-",
    company_name: companyInfo?.name || "-",
    total: Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0
    }).format(totalAmount),
    invoice_id: historyPayment.invoiceId,
    payment_link: `${process.env.HOST_FRONTEND}/member_payment?code=${historyPayment.invoiceId}`,
    contact: companyInfo?.whatsappNo || "-",
    jumlah_tagihan: Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0
    }).format(totalAmount),
  };

  return template.replace(/\[([^\]]+)\]/g, (match, key) => {
    return replacements[key.trim().toLowerCase()] ?? match;
  });
};

export const createWikuFeeJournal = async (historyPaymentId) => {
  try {
    const historyPayment = await HistoryPayment.findByPk(historyPaymentId);
    if (!historyPayment)
      return { success: false, message: "HistoryPayment tidak ditemukan" };

    const vendor = await Vendor.findByPk(historyPayment.vendorId);
    if (!vendor) return { success: false, message: "Vendor tidak ditemukan" };

    const wikuFee = historyPayment.wikuFee || 1500;

    const journal = await JournalVoucher.create({
      number: `WF-${generateJournalNumber()}`,
      transactionType: "WF",
      transactionTypeName: "Biaya Platform WhatsApp",
      referenceTable: "history_payment",
      referenceId: historyPayment.id,
      invoiceId: historyPayment.invoiceId,
      transDate: DateTime.now()
        .setZone("Asia/Jakarta")
        .toFormat("yyyy-MM-dd"),
      totalDebit: wikuFee,
      totalCredit: wikuFee,
      description: `Biaya platform Wiku Rp ${wikuFee.toLocaleString("id-ID")} untuk WhatsApp Payment (${historyPayment.invoiceId})`,
      vendorId: vendor.id,
      journalVersion: true,
      usedFor: "out",
    });

    const journalDetails = [
      {
        accountNo: "413",
        amountType: "DEBIT",
        amount: wikuFee,
      },
      {
        accountNo: "107",
        amountType: "CREDIT",
        amount: wikuFee,
      },
    ];

    const coaNumbers = ["413", "107"];
    const coaList = await ChartOfAccount.findAll({
      where: { accountNo: { [Op.in]: coaNumbers } },
    });

    const coaMap = {};
    coaList.forEach((c) => (coaMap[c.accountNo] = c));

    const finalDetails = journalDetails.map((item) => ({
      journalVoucherId: journal.id,
      chartOfAccountId: coaMap[item.accountNo].id,
      debit: item.amountType === "DEBIT" ? item.amount : 0,
      credit: item.amountType === "CREDIT" ? item.amount : 0,
      amountType: item.amountType,
      description: `Biaya platform WhatsApp ${historyPayment.invoiceId}`,
    }));

    await JournalVoucherDetail.bulkCreate(finalDetails);

    await HistoryPaymentDetail.create({
      historyPaymentId: historyPayment.id,
      title: "Biaya Platform WhatsApp",
      amount: -wikuFee,
      description: `Biaya platform Wiku Rp ${wikuFee.toLocaleString("id-ID")} untuk WhatsApp Payment (${historyPayment.invoiceId})`,
      showInvoice: false,
    });

    return { success: true, journalId: journal.id };
  } catch (error) {
    console.error("Error creating Wiku fee journal:", error);
    return { success: false, message: error.toString() };
  }
};

