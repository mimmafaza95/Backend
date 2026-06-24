#!/usr/bin/env node
// Simulasi Webhook dengan DATA ASLI dari DB

const PAYLOAD = {
  merchant_ref: "INV-79098159531-QRIS",
  total_amount: 152340,
  total_fee: 1817,
  amount_received: 150523,
};

// DATA ASLI DARI DATABASE
const INVOICE = {
  invoiceId: "INV-79098159531",
  totalAmount: 149000,
  amount: 149000,
  adminFee: 3340,
  vendorId: 563,
};

const VENDOR = {
  name: "SPN-Router",
  feePolicy: "full",
  customerAdminFee: 0,
};

const actualGatewayFee = PAYLOAD.total_fee;
const settlementFee = Math.ceil(PAYLOAD.amount_received * 0.01);

console.log('╔════════════════════════════════════════╗');
console.log('║   SIMULASI DENGAN DATA ASLI            ║');
console.log('╠════════════════════════════════════════╣');
console.log(`║ Vendor: ${VENDOR.name.padEnd(29)}║`);
console.log(`║ Policy: ${VENDOR.feePolicy.padEnd(29)}║`);
console.log(`║ Invoice: ${INVOICE.invoiceId.padEnd(26)}║`);
console.log('╠════════════════════════════════════════╣');
console.log(`║ totalAmount (harga):    Rp ${String(INVOICE.totalAmount.toLocaleString('id-ID')).padStart(10)}  ║`);
console.log(`║ adminFee:               Rp ${String(INVOICE.adminFee.toLocaleString('id-ID')).padStart(10)}  ║`);
console.log(`║ total_amount (dibayar): Rp ${String(PAYLOAD.total_amount.toLocaleString('id-ID')).padStart(10)}  ║`);
console.log(`║ total_fee (MDR):        Rp ${String(actualGatewayFee.toLocaleString('id-ID')).padStart(10)}  ║`);
console.log(`║ amount_received:        Rp ${String(PAYLOAD.amount_received.toLocaleString('id-ID')).padStart(10)}  ║`);
console.log('╠════════════════════════════════════════╣');
console.log(`║ VENDOR DAPAT: totalAmount = Rp ${String(INVOICE.totalAmount.toLocaleString('id-ID')).padStart(10)}  ║`);
console.log('╠════════════════════════════════════════╣');

const wikuBank = PAYLOAD.amount_received - settlementFee;
console.log(`║ Wiku di bank: ${String(wikuBank.toLocaleString('id-ID')).padStart(10)} (${String(PAYLOAD.amount_received.toLocaleString('id-ID')).padStart(10)} - 1%)  ║`);
console.log(`║ Wiku keep:  ${String((wikuBank - INVOICE.totalAmount).toLocaleString('id-ID')).padStart(10)} + Rp 1.000 admin fee  ║`);
console.log(`║ ${(wikuBank - INVOICE.totalAmount) >= 0 ? '✅ UNTUNG' : '❌ RUGI'}${' '.repeat(27)}║`);
console.log('╚════════════════════════════════════════╝');

console.log('\n✅ Kesimpulan:');
console.log(`   amount_received (${PAYLOAD.amount_received.toLocaleString('id-ID')}) > totalAmount (${INVOICE.totalAmount.toLocaleString('id-ID')})`);
const selisih = PAYLOAD.amount_received - INVOICE.totalAmount;
console.log(`   Selisih Rp ${selisih.toLocaleString('id-ID')} nutupin settlement fee Rp ${settlementFee.toLocaleString('id-ID')}?`);
if (selisih >= settlementFee) {
  console.log(`   ✅ YA (Rp ${selisih.toLocaleString('id-ID')} >= Rp ${settlementFee.toLocaleString('id-ID')})`);
} else {
  console.log(`   ❌ TIDAK (butuh tambahan Rp ${(settlementFee - selisih).toLocaleString('id-ID')} dari gross-up 1%)`);
}
