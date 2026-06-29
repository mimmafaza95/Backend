#!/usr/bin/env node
// SIMULASI KEUNTUNGAN WIKU DARI PENJUALAN VOUCHER (10% fee)
// Berdasarkan kode di paymentController.js (purchase_voucher)
// dan index.js (checkoutVoucher)

console.log('╔════════════════════════════════════════════╗');
console.log('║  SIMULASI VOUCHER RP 100.000              ║');
console.log('╠════════════════════════════════════════════╣');

const voucherPrice = 100000;
const adminFeePct = 0.10; // 10%
const gatewayFee = 750;   // fixed MDR Tripay

// Dari index.js: checkoutVoucher
const adminFeeWiku = Math.ceil(voucherPrice * adminFeePct); // 10.000
const totalToPay = voucherPrice + gatewayFee; // 100.750

// Asumsi MDR QRIS 0.6%
const mdrPct = 0.006;
const mdr = Math.ceil(totalToPay * mdrPct);
const amountReceived = totalToPay - mdr;

// Dari paymentController.js: receiveNotif -> purchase_voucher
const balancePlus = voucherPrice - adminFeeWiku; // 90.000
const vendorGets = balancePlus;

console.log(`\n📌 DATA: Voucher Rp ${voucherPrice.toLocaleString('id-ID')}`);
console.log('────────────────────────────────────────────');
console.log(`  Harga voucher:        Rp ${voucherPrice.toLocaleString('id-ID')}`);
console.log(`  Fee Wiku (10%):       Rp ${adminFeeWiku.toLocaleString('id-ID')}`);
console.log(`  gatewayFee (fixed):   Rp ${gatewayFee.toLocaleString('id-ID')}`);
console.log(`  Customer bayar:       Rp ${totalToPay.toLocaleString('id-ID')}`);
console.log(`  MDR TriPay (0.6%):    Rp ${mdr.toLocaleString('id-ID')}`);
console.log(`  amount_received:      Rp ${amountReceived.toLocaleString('id-ID')}`);
console.log(`  balancePlus:          Rp ${vendorGets.toLocaleString('id-ID')}`);

console.log(`\n📊 KEUNTUNGAN WIKU:`);
console.log('────────────────────────────────────────────');
const wikuRevenue = amountReceived - vendorGets;
console.log(`  Dari Tripay:          Rp ${amountReceived.toLocaleString('id-ID')}`);
console.log(`  Ke vendor:            Rp ${vendorGets.toLocaleString('id-ID')}`);
console.log(`  ════════════════════════════════`);
console.log(`  💰 Wiku profit:       Rp ${wikuRevenue.toLocaleString('id-ID')}`);
console.log(`  📊 Margin:            ${((wikuRevenue / voucherPrice) * 100).toFixed(1)}% dari harga voucher`);

// TIDAK kena settlement fee 1% (isSettled: true langsung)
console.log(`\n  ✅ Settlement fee 1%: TIDAK KENA (isSettled langsung true)`);
console.log(`  ✅ Admin fee withdraw: TIDAK KENA (bukan payment_subscription)`);
