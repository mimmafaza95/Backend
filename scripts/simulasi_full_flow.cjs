#!/usr/bin/env node
// SIMULASI END-TO-END: MemberPayment → Webhook → Saldo Vendor
// Data riil dari invoice INV-79098159531
// Fee policy: FULL (customer bayar semua)

const DATA = {
  // Dari MEMBER (DB)
  member: { price: 149000, package: "Start" },
  
  // Dari INVOICE (DB)  
  invoice: { totalAmount: 149000, amount: 149000, adminFee: 0 },
  
  // Dari VENDOR (DB)
  vendor: { name: "SPN-Router", feePolicy: "full", customerAdminFee: 0 },
  
  // Dari TRIPAY PAYMENT CHANNEL (contoh QRIS)
  channel: { code: "QRIS", fee: { flat: 0, percent: 1.19 } },
};

const SETTLEMENT_PCT = 0.01;

console.log('╔══════════════════════════════════════════════════╗');
console.log('║  SIMULASI FULL FLOW MEMBER PAYMENT → WEBHOOK   ║');
console.log('╠══════════════════════════════════════════════════╣');
console.log('║ Vendor: SPN-Router          Policy: FULL        ║');
console.log(`║ Harga Paket: Rp ${DATA.member.price.toLocaleString('id-ID').padStart(12)}         ║`);
console.log('╚══════════════════════════════════════════════════╝');

// ============================================
// STEP 1: Member Payment - Pilih Metode QRIS
// ============================================
console.log('\n📌 STEP 1 — MEMBER MEMILIH PEMBAYARAN QRIS');
console.log('──────────────────────────────────────────────');

// Di frontend (MemberPayment.vue), calculatedAdminFee:
// percent = channel.fee.percent + SETTLEMENT_PCT (1% biaya settlement)
const percent = DATA.channel.fee.percent + SETTLEMENT_PCT * 100; // 1.19% + 1% = 2.19%
const flat = DATA.channel.fee.flat;
const subtotal = DATA.member.price;

const divisor = (1 - percent / 100);
const actualFee = Math.ceil((subtotal + flat) / divisor - subtotal);

console.log(`   Channel MDR:        ${DATA.channel.fee.percent}% + 1% (settlement) = ${percent}%`);
console.log(`   subtotal (harga):   Rp ${subtotal.toLocaleString('id-ID')}`);
console.log(`   actualFee (admin):  Rp ${actualFee.toLocaleString('id-ID')}`);
console.log(`   ════════════════════════════════`);
const totalDisplay = subtotal + actualFee;
console.log(`   💳 Total dibayar:    Rp ${totalDisplay.toLocaleString('id-ID')}`);

// ============================================
// STEP 2: Backend - Buat Transaksi TriPay
// ============================================
console.log('\n📌 STEP 2 — BACKEND MEMBUAT TRANSAKSI TRIPAY');
console.log('──────────────────────────────────────────────');

// Di paymentGetway.js, setPaymentTripay:
// percent = channel.fee.percent + SETTLEMENT_PCT
const gPercent = DATA.channel.fee.percent + SETTLEMENT_PCT * 100;
const baseAmount = subtotal; // totalAmount (harga paket)

// Gross-up: finalAmount = ceil(baseAmount / (1 - percent/100))
const gDivisor = (1 - gPercent / 100);
const finalAmount = Math.ceil(baseAmount / gDivisor);
const gatewayFee = finalAmount - baseAmount;

console.log(`   baseAmount:         Rp ${baseAmount.toLocaleString('id-ID')}`);
console.log(`   gross-up percent:   ${gPercent}%`);
console.log(`   finalAmount:        Rp ${finalAmount.toLocaleString('id-ID')}`);
console.log(`   gatewayFee:         Rp ${gatewayFee.toLocaleString('id-ID')}`);

// ============================================
// STEP 3: Webhook TriPay Callback
// ============================================
console.log('\n📌 STEP 3 — WEBHOOK TRIPAY (receiveNotif)');
console.log('──────────────────────────────────────────────');

// TriPay callback payload (simulasi)
const callback = {
  merchant_ref: `INV-79098159531-QRIS`,
  total_amount: finalAmount,
  fee_merchant: Math.ceil(finalAmount * (DATA.channel.fee.percent / 100)), // MDR actual
  fee_customer: 0,
  total_fee: Math.ceil(finalAmount * (DATA.channel.fee.percent / 100)),
  amount_received: finalAmount - Math.ceil(finalAmount * (DATA.channel.fee.percent / 100)),
  status: "PAID",
  payment_method: "QRIS by ShopeePay",
  payment_method_code: "QRIS",
};

// Hitung ulang dengan persis
const actualMdr = callback.total_fee;
const amountReceived = callback.amount_received;

console.log(`   total_amount:       Rp ${callback.total_amount.toLocaleString('id-ID')}`);
console.log(`   total_fee (MDR):    Rp ${actualMdr.toLocaleString('id-ID')}`);
console.log(`   amount_received:    Rp ${amountReceived.toLocaleString('id-ID')}`);

// ============================================
// STEP 4: sendNotifMember - Update Balance Pending
// ============================================
console.log('\n📌 STEP 4 — SENDNOTIFMEMBER (Tambah Saldo Vendor)');
console.log('────────────────────────────────────────────────────');

// Vendor hanya dapat totalAmount (harga paket) — sesuai implementasi terbaru
const netIncrement = DATA.member.price;
console.log(`   Vendor balance:     Rp ${netIncrement.toLocaleString('id-ID')} (totalAmount)`);
console.log(`   ════════════════════════════════`);
console.log(`   💰 balance_pending += Rp ${netIncrement.toLocaleString('id-ID')}`);

// ============================================
// STEP 5: Settlement TriPay - Dana ke Bank Wiku
// ============================================
console.log('\n📌 STEP 5 — SETTLEMENT TRIPAY (Dana ke Bank Wiku)');
console.log('─────────────────────────────────────────────────────');

const settlementFee = Math.ceil(amountReceived * SETTLEMENT_PCT);
const wikuBank = amountReceived - settlementFee;

console.log(`   amount_received:    Rp ${amountReceived.toLocaleString('id-ID')}`);
console.log(`   settlement fee 1%:  Rp ${settlementFee.toLocaleString('id-ID')}`);
console.log(`   ════════════════════════════════`);
console.log(`   🏦 Wiku di bank:    Rp ${wikuBank.toLocaleString('id-ID')}`);

// ============================================
// STEP 6: Settlement CRON - Pending → Balance
// ============================================
console.log('\n📌 STEP 6 — CRON SETTLEMENT (balance_pending → balance)');
console.log('────────────────────────────────────────────────────────');

console.log(`   balance_pending -= Rp ${netIncrement.toLocaleString('id-ID')}`);
console.log(`   balance +=        Rp ${netIncrement.toLocaleString('id-ID')}`);

// ============================================
// FINAL: Ringkasan
// ============================================
console.log('\n═══════════════════════════════════════════');
console.log('            RINGKASAN');
console.log('═══════════════════════════════════════════');

console.log(`\n   💳 Customer bayar:     Rp ${callback.total_amount.toLocaleString('id-ID')}`);
console.log(`   ├─ MDR TriPay:          Rp ${actualMdr.toLocaleString('id-ID')}`);
console.log(`   ├─ Biaya settlement:    Rp ${settlementFee.toLocaleString('id-ID')}`);
console.log(`   └─ masuk ke bank Wiku:  Rp ${wikuBank.toLocaleString('id-ID')}`);
console.log(`\n   💰 Vendor dapat:        Rp ${netIncrement.toLocaleString('id-ID')} ✅`);
console.log(`   📊 Wiku keep:           Rp ${(wikuBank - netIncrement).toLocaleString('id-ID')}`);
console.log(`   📊 + admin fee withdraw Rp 1.000`);
console.log(`\n   ✅ UNTUNG: Rp ${(wikuBank - netIncrement + 1000).toLocaleString('id-ID')} per transaksi`);
