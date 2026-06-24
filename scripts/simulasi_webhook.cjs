#!/usr/bin/env node
// Simulasi Webhook TriPay - tanpa DB (berdasarkan payload)
// Untuk cek database real, jalankan dari server yang bisa akses DB

const PAYLOAD = {
  reference: "T485273451029150BDU",
  merchant_ref: "INV-79098159531-QRIS",
  payment_method: "QRIS by ShopeePay",
  total_amount: 152340,
  fee_merchant: 1817,
  total_fee: 1817,
  amount_received: 150523,
  status: "PAID"
};

// ========================
// DATA DARI INVOICE (asumsi dari DB)
// ========================
const INVOICE = {
  totalAmount: 150000,   // harga paket pelanggan
  amount: 150000,
  adminFee: 1817,        // biaya admin = total_fee TriPay (full policy)
  gatewayFee: 0,
  uniqueCode: 0,
  paymentType: "payment_subscription"
};

// ========================
// KONFIGURASI VENDOR
// ========================
const VENDOR_CONFIG = {
  feePolicy: "full",       // bisa: full, subsidi, free
  customerAdminFee: 1000   // cap untuk subsidi
};

const SETTLEMENT_FEE_PCT = 0.01;

function simulate(label, policy, customerAdminFee) {
  const totalAmount = INVOICE.totalAmount;
  const amountReceived = PAYLOAD.amount_received;
  const actualGatewayFee = PAYLOAD.total_fee;
  const settlementFee = Math.ceil(amountReceived * SETTLEMENT_FEE_PCT);
  const wikuBank = amountReceived - settlementFee;

  let netIncrement = totalAmount;

  if (policy === 'full') {
    // Customer bayar semua fee, vendor dapat full totalAmount
  } else if (policy === 'subsidi') {
    const subsidi = Math.max(0, actualGatewayFee - customerAdminFee);
    netIncrement = totalAmount - subsidi;
  } else if (policy === 'free') {
    netIncrement = totalAmount - actualGatewayFee;
  }

  netIncrement = Math.max(0, netIncrement);

  console.log(`\n━━━ ${label} ━━━`);
  console.log(`totalAmount (harga paket): Rp ${totalAmount.toLocaleString('id-ID')}`);
  console.log(`actualGatewayFee (MDR):    Rp ${actualGatewayFee.toLocaleString('id-ID')}`);
  console.log(`amount_received:           Rp ${amountReceived.toLocaleString('id-ID')}`);
  console.log(`settlement fee 1%:         Rp ${settlementFee.toLocaleString('id-ID')}`);
  console.log(`────────────────────────────────`);
  console.log(`💰 Vendor balance:         Rp ${netIncrement.toLocaleString('id-ID')}`);
  console.log(`🏦 Wiku di bank:           Rp ${wikuBank.toLocaleString('id-ID')}`);
  console.log(`💼 Wiku keep:              Rp ${(wikuBank - netIncrement).toLocaleString('id-ID')}`);
  console.log(`📊 + admin fee nanti:      Rp 1.000`);
  console.log(`${(wikuBank - netIncrement) >= 0 ? '✅ UNTUNG' : '❌ RUGI'}`);
}

// ========================
// SIMULASI 3 SKENARIO
// ========================
console.log('╔════════════════════════════════════════╗');
console.log('║   SIMULASI WEBHOOK TRIPAY              ║');
console.log('╠════════════════════════════════════════╣');
console.log('║ PAYLOAD:                               ║');
console.log(`║ total_amount:    Rp ${PAYLOAD.total_amount.toLocaleString('id-ID')}`);
console.log(`║ total_fee:       Rp ${PAYLOAD.total_fee.toLocaleString('id-ID')}`);
console.log(`║ amount_received: Rp ${PAYLOAD.amount_received.toLocaleString('id-ID')}`);
console.log(`║ merchant_ref:    ${PAYLOAD.merchant_ref}`);
console.log('╚════════════════════════════════════════╝');

simulate('FULL (customer bayar semua biaya)', 'full');
simulate('SUBSIDI (vendor subsidi Rp 1.000)', 'subsidi', 1000);
simulate('FREE (vendor tanggung semua biaya)', 'free');

// ========================
// SIMULASI GROSS-UP
// ========================
console.log('\n\n╔════════════════════════════════════════╗');
console.log('║   SIMULASI GROSS-UP (+1% SETTLEMENT)   ║');
console.log('╚════════════════════════════════════════╝');

const mdrPct = PAYLOAD.total_fee / PAYLOAD.total_amount;
const gPct = (mdrPct + 0.01) * 100;
const base = INVOICE.totalAmount;
const final = Math.ceil(base / (1 - gPct / 100));
const mdr = Math.ceil(final * mdrPct);
const ar = final - mdr;
const sf = Math.ceil(ar * 0.01);
const wb = ar - sf;

console.log(`\nMDR actual:            ${(mdrPct * 100).toFixed(2)}%`);
console.log(`Gross-up percent:      ${gPct.toFixed(2)}%`);
console.log(`baseAmount:            Rp ${base.toLocaleString('id-ID')}`);
console.log(`Customer bayar:        Rp ${final.toLocaleString('id-ID')}`);
console.log(`MDR:                   Rp ${mdr.toLocaleString('id-ID')}`);
console.log(`amount_received:       Rp ${ar.toLocaleString('id-ID')}`);
console.log(`settlement 1%:         Rp ${sf.toLocaleString('id-ID')}`);
console.log(`──────────────────────────────────────────`);
console.log(`🏦 Wiku di bank:        Rp ${wb.toLocaleString('id-ID')}`);
console.log(`💰 Vendor dapat:        Rp ${base.toLocaleString('id-ID')} (harga paket)`);
console.log(`💼 Wiku untung:         Rp ${(wb - base).toLocaleString('id-ID')} + Rp 1.000 admin fee ✅`);
console.log(`\nKenaikan customer: Rp ${(final - PAYLOAD.total_amount).toLocaleString('id-ID')} (≈1%)`);
