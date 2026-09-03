import HistoryPayment from "../../models/HistoryPayment.js";
import Member from "../../models/Member.js";
import Vendor from "../../models/Vendor.js";
import RekeningVendor from "../../models/RekeningVendor.js";
import Users from "../../models/Users.js";
import WhatsappModule from "../../models/WhatsappModule.js";
import VendorSubscription from "../../models/VendorSubscription.js";
import Package from "../../models/Package.js";
import {
  setPaymentStepDirectApi,
  setPaymentMidtrans,
  setPaymentXendit,
  setPaymentTripay,
  getTripayChannels,
} from "../../helper/paymentGetway.js";
import {
  getLastDateOfCurrentMonth,
  decryptData,
} from "../../helper/HelperAll.js";
import { DateTime } from "luxon";
import axios from "axios";
import { Op } from "sequelize";
import WhatsappClient from "../../helper/WhatsapClient.js";

export const checkSession = async (req, res) => {
  try {
    const { sessionId } = req.params;

    const waDevice = await WhatsappModule.findOne({
      where: { 
        token: sessionId, 
        userId: {
            [Op.not] : null
        } 
        },
      include: {
        model: Users,
        include: [
          {
            model: VendorSubscription,
            include: Package,
          },
          {
            model: RekeningVendor,
            attributes: ["isWaPaymentActive"],
          },
        ],
      },
    });
    console.log(waDevice, "ini hasil nya");

    if (!waDevice || !waDevice.user) {
      return res.json({ success: false, message: "Device tidak valid" });
    }

    const packageSlug = waDevice.user.vendor_subcription?.package?.slug || "";
    const isWaPaymentActive =
      waDevice.user.rekening_vendor?.isWaPaymentActive || false;

    const allowedPackages = ["pro", "business", "enterprise"];
    if (!allowedPackages.includes(packageSlug.toLowerCase())) {
      return res.json({
        success: false,
        message: "Layanan ini hanya tersedia untuk paket PRO, BISNIS, dan ENTERPRISE",
      });
    }

    if (!isWaPaymentActive) {
      return res.json({
        success: false,
        message: "Layanan pembayaran WhatsApp belum diaktifkan oleh vendor",
      });
    }

    return res.json({ success: true, message: "Session valid" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
export const checkBillingByCode = async (req, res) => {
  try {
    const { customerCode } = req.params;
    const sessionId = req.query.sessionId;

    // 1. Cek Paket Vendor berdasarkan sessionId (Token Device)
 
    if (sessionId) {
      const waDevice = await WhatsappModule.findOne({
        where: { 
            token: sessionId,
            userId: {
                [Op.not] : null
            }
        },
        include: {
          model: Users,
          include: {
            model: VendorSubscription,
            include: Package,
          },
        },
      });

      
      if (!waDevice || !waDevice.user) {
        return res.json({ success: false, message: "Device tidak valid" });
      }


      const packageSlug = waDevice.user.vendor_subcription?.package?.slug || "";
      const allowedPackages = ["pro", "business", "enterprise"];
      if (!allowedPackages.includes(packageSlug.toLowerCase())) {
        return res.json({
          success: false,
          message:
            "Fitur pembayaran otomatis hanya tersedia untuk paket PRO, BISNIS, dan ENTERPRISE",
        });
      }
    }

    const member = await Member.findOne({
      where: { customerCode },
      include: [
        {
          model: Users,
          attributes: ["id", "name", "email"],
        },
        {
          model: Vendor,
          attributes: ["id", "name", "vendorLogo", "userId"],
        },
      ],
    });

    if (!member) {
      return res.json({
        success: false,
        message: "ID Pelanggan tidak ditemukan",
      });
    }

    const getRekening = await RekeningVendor.findOne({
      where: { userId: member.vendor.userId },
    });

    if (!getRekening || !getRekening.isWaPaymentActive) {
      return res.json({
        success: false,
        message: "Layanan pembayaran WhatsApp belum aktif untuk perusahaan ini",
      });
    }

    const billing = await HistoryPayment.findOne({
      where: {
        memberId: member.id,
        status: "PENDING",
      },
      order: [["createdAt", "DESC"]],
    });

    if (!billing) {
      return res.json({
        success: false,
        message: "Tidak ada tagihan pending untuk ID ini",
      });
    }

    // 1. Ambil data semua channel dari Tripay
    let apiKey = null;
    if (["tripay", "default"].includes(getRekening.vendorPaymentType)) {
      if (getRekening.vendorPaymentType === "tripay" && getRekening.key1) {
        apiKey = decryptData(getRekening.key1);
      }
    }

    const tripayRes = await getTripayChannels(apiKey);
    let allTripayMethods = tripayRes.success ? tripayRes.data : [];

    // 2. Cek apa saja yang dipilih vendor di database
    let selectedCodes = getRekening.paymentMethodSelected
      ? typeof getRekening.paymentMethodSelected === "string"
        ? JSON.parse(getRekening.paymentMethodSelected)
        : getRekening.paymentMethodSelected
      : [];

    // 3. Gabungkan: Jika ada pilihan di DB, filter; jika tidak, tampilkan semua dari Tripay
    let allowedMethods = [];
    if (selectedCodes.length > 0) {
      allowedMethods = allTripayMethods
        .filter((m) => selectedCodes.includes(m.code))
        .map((m) => ({ code: m.code, name: m.name, group: m.group }));
    } else {
      allowedMethods = allTripayMethods.map((m) => ({
        code: m.code,
        name: m.name,
        group: m.group,
      }));
    }

    // Susun berurutan berdasarkan group agar tampilan di WA rapi
    allowedMethods.sort((a, b) => (a.group || "").localeCompare(b.group || ""));

    // 4. Fallback jika list masih kosong
    if (allowedMethods.length === 0) {
      allowedMethods = [
        { code: "QRIS", name: "QRIS", group: "QRIS" },
        {
          code: "BCAVA",
          name: "BCA Virtual Account",
          group: "Virtual Account",
        },
        {
          code: "MANDIRIVA",
          name: "Mandiri Virtual Account",
          group: "Virtual Account",
        },
        {
          code: "BNIVA",
          name: "BNI Virtual Account",
          group: "Virtual Account",
        },
      ];
    }

    return res.json({
      success: true,
      member: {
        name: member.user.name,
        customerCode: member.customerCode,
      },
      billing: {
        id: billing.id,
        invoiceId: billing.invoiceId,
        amount: billing.amount,
        totalAmount: billing.totalAmount,
        monthYear:
          billing.monthYear && billing.monthYear.includes("-")
            ? DateTime.fromFormat(billing.monthYear, "yyyy-MM")
                .setLocale("id")
                .toFormat("MMMM yyyy")
            : billing.monthYear,
        status: billing.status,
      },
      allowedMethods: allowedMethods,
    });
  } catch (error) {
    console.error("WA Check Billing Error:", error);
    return res.status(500).json({
      success: false,
      message: error.toString(),
    });
  }
};

export const payBillingWA = async (req, res) => {
  try {
    const { historyPaymentId, paymentMethod, senderBankType } = req.body;

    const history = await HistoryPayment.findOne({
      where: { id: historyPaymentId },
      include: [
        {
          model: Member,
          required: true,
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

    if (!history) {
      return res.json({ success: false, message: "Tagihan tidak ditemukan" });
    }

    const vendor = await Vendor.findOne({
      where: { id: history.member.vendorId },
      raw: true,
      nest: true,
    });

    const getRekening = await RekeningVendor.findOne({
      where: { userId: vendor.userId },
    });

    if (!getRekening) {
      return res.json({
        success: false,
        message: "Konfigurasi pembayaran perusahaan tidak ditemukan",
      });
    }

    if (!getRekening.isWaPaymentActive) {
      return res.json({
        success: false,
        message: "Layanan pembayaran WhatsApp dinonaktifkan oleh perusahaan",
      });
    }

    // Cek apakah metode pembayaran ini diperbolehkan
    if (getRekening.paymentMethodSelected) {
      const allowedMethods =
        typeof getRekening.paymentMethodSelected === "string"
          ? JSON.parse(getRekening.paymentMethodSelected)
          : getRekening.paymentMethodSelected;

      if (
        allowedMethods.length > 0 &&
        !allowedMethods.includes(paymentMethod)
      ) {
        return res.json({
          success: false,
          message: `Metode ${paymentMethod} tidak tersedia. Silakan gunakan metode lain.`,
        });
      }
    }

    vendor["key1"] = getRekening.key1;
    vendor["key2"] = getRekening.key2;

    // -----------------------------------------------------------------
    // LOGIKA FEE: Policy Admin + Wiku Fee (300)
    // -----------------------------------------------------------------
    const policy = getRekening.feePolicy || "full";
    const adminFeeCap = parseFloat(getRekening.customerAdminFee || 4000);
    let finalAdminFee = policy === "free" ? 0 : adminFeeCap;

    const isTripayBased = ["default", "tripay"].includes(
      getRekening.vendorPaymentType,
    );
    let actualGatewayFee = 0;

    if (isTripayBased && paymentMethod && policy !== "free") {
      try {
        let apiKey =
          getRekening.vendorPaymentType === "default"
            ? process.env.API_KEY_TRIPAY
            : decryptData(getRekening.key1);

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
            const SETTLEMENT_FEE_PERCENT = parseFloat(process.env.SETTLEMENT_FEE_PERCENT || "0.01");
            const percent = parseFloat(selectedChannel.total_fee.percent || 0) + SETTLEMENT_FEE_PERCENT * 100;
            actualGatewayFee = Math.ceil(
              (history.totalAmount + flat) / (1 - percent / 100) -
                history.totalAmount,
            );

            if (policy === "full") {
              finalAdminFee = actualGatewayFee;
            } else if (policy === "subsidi") {
              finalAdminFee = Math.max(0, actualGatewayFee - adminFeeCap);
            }
          }
        }
      } catch (e) {
        console.error("WA Dynamic Fee Error:", e.message);
      }
    }

    const currentTotalAmount = Math.round(
      parseFloat(history.totalAmount || 0) + parseFloat(finalAdminFee || 0),
    );

    const params = {
      vendor,
      members: history.member,
      amount: currentTotalAmount,
      akhirBulan:
        getLastDateOfCurrentMonth() -
        Number(DateTime.now().setZone("Asia/Jakarta").toFormat("dd")),
      history,
      paymentMethod,
      senderBankType,
      origin: process.env.HOST_FRONTEND || "http://localhost:5173",
      finalAdminFee,
    };

    let response = { success: false, paymentUrl: null };

    // Reuse gateway logic
    if (getRekening.vendorPaymentType === "default")
      response = await setPaymentStepDirectApi(params);
    else if (getRekening.vendorPaymentType === "midtrans")
      response = await setPaymentMidtrans(params);
    else if (getRekening.vendorPaymentType === "xendit")
      response = await setPaymentXendit(params);
    else if (getRekening.vendorPaymentType === "tripay")
      response = await setPaymentTripay(params);

    if (response.success) {
      await HistoryPayment.update(
        {
          adminFee: finalAdminFee,
          gatewayFee: actualGatewayFee,
          paymentMethod: paymentMethod,
          isPaymentWa: true,
        },
        { where: { id: history.id } },
      );
    }

    return res.json(response);
  } catch (error) {
    console.error("WA Pay Billing Error:", error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};

// ───────────────────────────────────────────────
// Fonnte Payment Webhook (incoming messages)
// ───────────────────────────────────────────────
const fonnteChatState = {};

export const fonntePaymentWebhook = async (req, res) => {
  try {
    const { deviceToken } = req.query;
    const { sender, message, isGroup } = req.body;

    if (!sender || !message) {
      return res.status(400).json({ success: false, message: "Invalid data" });
    }
    if (isGroup) {
      return res.json({ success: true });
    }

    const device = await WhatsappModule.findOne({
      where: { token: deviceToken, deviceType: "fonnte" },
      include: {
        model: Users,
        include: [
          { model: VendorSubscription, include: Package },
          { model: RekeningVendor, attributes: ["isWaPaymentActive"] },
        ],
      },
    });

    if (!device?.user) {
      return res.json({ success: false, message: "Device tidak valid" });
    }

    const packageSlug = device.user.vendor_subcription?.package?.slug || "";
    const allowedPackages = ["pro", "business", "enterprise"];
    if (!allowedPackages.includes(packageSlug.toLowerCase())) {
      return res.json({ success: true });
    }
    if (!device.user.rekening_vendor?.isWaPaymentActive) {
      return res.json({ success: true });
    }

    const text = message.trim();
    const upperText = text.toUpperCase();
    const stateKey = `${deviceToken}_${sender}`;
    const currentState = fonnteChatState[stateKey];

    if (upperText !== "/BAYAR" && !currentState) {
      return res.json({ success: true });
    }

    const send = async (msg) => {
      await WhatsappClient.sendMessage([{ number: sender, message: msg }], deviceToken, undefined, device.id);
    };

    // 1. /BAYAR
    if (upperText === "/BAYAR") {
      fonnteChatState[stateKey] = { step: "WAITING_ID" };
      await send("Halo! 👋 Untuk membayar tagihan, silakan balas pesan ini dengan memasukkan *ID Pelanggan* Anda.");
      return res.json({ success: true });
    }

    // 2. WAITING_ID
    if (currentState?.step === "WAITING_ID") {
      fonnteChatState[stateKey] = { step: "WAITING_ID" };
      await send(`🔍 Sedang mengecek tagihan untuk ID: *${upperText}*...`);

      try {
        const baseUrl = `${req.protocol}://${req.get("host")}`;
        const { data } = await axios.get(`${baseUrl}/wa/check-billing/${encodeURIComponent(upperText)}?sessionId=${deviceToken}`);

        if (data.success) {
          const { member, billing, allowedMethods } = data;
          fonnteChatState[stateKey] = { step: "WAITING_METHOD", customerCode: member.customerCode, billingId: billing.id };

          let msg = `📑 *RINCIAN TAGIHAN*\n\n`;
          msg += `Nama: *${member.name}*\nID Pelanggan: *${member.customerCode}*\n`;
          msg += `Periode: ${billing.monthYear}\n`;
          msg += `Total: *Rp ${billing.totalAmount.toLocaleString("id-ID")}*\n\n`;
          msg += `Silakan pilih *METODE* pembayaran:\n`;

          const methods = (allowedMethods?.length > 0 ? allowedMethods : [{ code: "QRIS", name: "QRIS", group: "QRIS" }])
            .filter(v => !["ALFAMART", "INDOMARET", "PERMATA_DIRECT"].includes(v.code));

          let grp = "";
          methods.forEach(m => {
            const g = m.group || "Lainnya";
            if (g !== grp) { grp = g; msg += `\n*${g.toUpperCase()}*\n`; }
            msg += `- *${m.code.toUpperCase()}* (${m.name})\n`;
          });
          msg += `\n_Balas dengan kode di atas (Contoh: ${methods[0].code.toUpperCase()})_`;
          await send(msg);
        } else {
          await send(`❌ ${data.message}`);
        }
      } catch (e) {
        await send("❌ Gagal menghubungi server billing. Silakan coba lagi.");
      }
      return res.json({ success: true });
    }

    // 3. WAITING_METHOD
    if (currentState?.step === "WAITING_METHOD") {
      await send(`⏳ Sedang memproses pembayaran *${upperText}*...`);

      try {
        const baseUrl = `${req.protocol}://${req.get("host")}`;
        const { data } = await axios.post(`${baseUrl}/wa/pay-billing`, {
          historyPaymentId: currentState.billingId,
          paymentMethod: upperText,
        });

        if (data.success) {
          delete fonnteChatState[stateKey];
          const d = data.data;
          let msg = `✅ *INSTRUKSI PEMBAYARAN ${upperText}*\n\n`;
          msg += `Total: *Rp ${d.amount.toLocaleString("id-ID")}*\n`;
          if (d.va_number) msg += `Nomor VA: *${d.va_number}*\n`;
          if (d.pay_code) msg += `Kode Bayar: *${d.pay_code}*\n`;
          if (d.qr_url) msg += `\nScan QRIS: ${d.qr_url}`;
          msg += `\n\nSilakan selesaikan pembayaran sebelum kedaluwarsa. Terima kasih! 🙏`;
          await send(msg);
        } else {
          fonnteChatState[stateKey] = { step: "WAITING_METHOD", customerCode: currentState.customerCode, billingId: currentState.billingId };
          await send(`⚠️ Gagal: ${data.message}. Silakan coba metode lain.`);
        }
      } catch (e) {
        await send("⚠️ Gagal memproses pembayaran. Silakan coba lagi.");
      }
      return res.json({ success: true });
    }

    return res.json({ success: true });
  } catch (error) {
    console.error("Fonnte Payment Webhook Error:", error);
    return res.status(500).json({ success: false, message: error.toString() });
  }
};
