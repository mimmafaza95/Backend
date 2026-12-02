import dotenv from "dotenv";
dotenv.config();

import HistoryPayment from "../src/models/HistoryPayment.js";
import Vendor from "../src/models/Vendor.js";
import WithdrawalRequest from "../src/models/WithdrawalRequest.js";
import { DateTime } from "luxon";
import jwt from "jsonwebtoken";
import { sendNotifMember } from "../src/controller/paymentController.js";
import { runSettlePayment } from "../src/controller/scheduleController.js";

const BASE = "http://localhost:5001";
const log = (s) => console.log(s);
const WITHDRAW = process.argv.includes("--withdraw");

async function main() {
  const vendorId = 604; // RT/RW Net Kenanga
  const memberId = 14580; // ryanzaky
  const userId = 16732; // pemilik Kenanga

  let vendor = await Vendor.findByPk(vendorId);
  log(`[1] Awal            : balance=${vendor.balance} balance_pending=${vendor.balance_pending}`);

  // 2. Invoice PENDING (state saat pelanggan membuka halaman tagihan)
  const invoiceId = "INV-SIM-" + Date.now();
  const history = await HistoryPayment.create({
    invoiceId,
    title: "Tagihan Bulan 11-2026 (Simulasi Tripay)",
    name: "ryanzaky",
    status: "PENDING",
    paymentType: "payment_subscription",
    amount: 70000,
    totalAmount: 70000,
    adminFee: 0,
    vendorId,
    memberId,
    userId,
    monthYear: "2026-11",
  });
  log(`[2] Invoice PENDING  : ${invoiceId} (Rp 70.000)`);

  // 3. Webhook Tripay PAID — replikasi bagian sukses receiveNotif (fee policy: full)
  const tripayCallback = {
    status: "PAID",
    reference: "TRX-SIM-" + Date.now(),
    merchant_ref: `${invoiceId}-QRIS`,
    payment_method: "QRIS",
    payment_method_code: "QRIS",
    amount: 70000,
    total_fee: 4000,
    amount_received: 66000,
  };
  await history.update({
    status: "SUCCESS",
    approveBy: "system",
    approveDate: DateTime.now().setZone("Asia/Jakarta").minus({ days: 1 }).toJSDate(),
    payload: JSON.stringify(tripayCallback),
    paymentMethod: "QRIS",
    gatewayFee: 4000,
    adminFee: 4000, // fee policy "full": adminFee disamakan gatewayFee (spt receiveNotif)
    isSettled: false,
  });
  log(`[3] Webhook PAID     : fee Tripay Rp 4.000, merchant_ref=${tripayCallback.merchant_ref}`);

  try {
    await sendNotifMember({ memberId, historyPayment: history });
  } catch (e) {
    log(`    (notifikasi non-kritis gagal: ${e.message})`);
  }
  vendor = await Vendor.findByPk(vendorId);
  log(`[4] Setelah webhook  : balance=${vendor.balance} balance_pending=${vendor.balance_pending}  <- dana masuk PENDING`);

  // 5. Settlement harian 21:00 WIB (approveDate kemarin → langsung masuk antrean)
  const settled = await runSettlePayment();
  vendor = await Vendor.findByPk(vendorId);
  log(`[5] Settle (${String(settled).padStart(2)} trx)     : balance=${vendor.balance} balance_pending=${vendor.balance_pending}`);

  // 6-7. Withdraw hanya jika flag --withdraw diberikan
  let finalWd = null;
  if (WITHDRAW) {
    const mitraToken = jwt.sign({ userId, role: "vendor" }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: "10m" });
    const reqWithdraw = await fetch(`${BASE}/isp/withdraw`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${mitraToken}` },
      body: JSON.stringify({ amount: 50000 }),
    });
    const reqJson = await reqWithdraw.json();
    vendor = await Vendor.findByPk(vendorId);
    log(`[6] Mitra withdraw  : ${reqJson.message}; balance=${vendor.balance} (Rp 50.000 dipotong)`);

    const wd = reqJson.data;
    const ispToken = jwt.sign({ userId: 16693, email: "admin@industriquality.id", role: "isp" }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: "10m" });
    const approveRes = await fetch(`${BASE}/isp/withdraw/status/${wd.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ispToken}` },
      body: JSON.stringify({ status: "APPROVED" }),
    });
    const approveJson = await approveRes.json();
    finalWd = await WithdrawalRequest.findByPk(wd.id);
    log(`[7] ISP approve     : ${approveJson.message}`);
  } else {
    log(`[6] Withdraw        : dilewati (jalankan dengan flag --withdraw bila perlu)`);
  }

  log(`\n=== RINGKASAN ===`);
  log(`Invoice           : ${history.invoiceId} | ${history.status} | settled=${history.isSettled}`);
  log(`Vendor 604        : balance=${vendor.balance} | balance_pending=${vendor.balance_pending}`);
  if (finalWd) {
    log(`Withdraw #${finalWd.id}      : ${finalWd.status} | Rp ${finalWd.amount} | rekening ${finalWd.bankName} ${finalWd.accountNumber} a.n. ${finalWd.accountName}`);
  } else {
    log(`Siap              : login mitra RT/RW Net Kenanga → Pengaturan → Penarikan Dana → request penarikan`);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error("SIMULASI ERROR:", e);
  process.exit(1);
});
