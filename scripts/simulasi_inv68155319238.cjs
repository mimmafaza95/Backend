#!/usr/bin/env node
// Simulasi invoice INV-68155319238 dengan fix terbaru

const INVOICE = {
  invoiceId: "INV-68155319238",
  totalAmount: 149000,
  amount: 149000,
  adminFee_old: 3340,     // nilai sebelum fix (di DB skrg)
  adminFee_new: null,     // nilai setelah fix (dihitung)
  gatewayFee_old: 3340,   // nilai sebelum fix
  gatewayFee_new: null,   // nilai setelah fix (dari callback)
};

const CALLBACK = {
  total_amount: 152340,
  total_fee: 1817,
  amount_received: 150523,
};

const REKENING = {
  feePolicy: "full",
  customerAdminFee: 0,
};

const actualGatewayFee = CALLBACK.total_fee;
const cap = REKENING.customerAdminFee;
const SETTLEMENT_PCT = 0.01;

// Hitung adminFee berdasarkan fee policy
let adjustedAdminFee;
if (REKENING.feePolicy === 'full') {
  adjustedAdminFee = actualGatewayFee;
} else if (REKENING.feePolicy === 'subsidi') {
  adjustedAdminFee = Math.min(actualGatewayFee, cap);
} else {
  adjustedAdminFee = 0;
}

const adjustedGatewayFee = actualGatewayFee;

// Net increment (balance vendor)
const netIncrement = INVOICE.totalAmount
  - (REKENING.feePolicy === 'full' ? 0
    : REKENING.feePolicy === 'subsidi' ? Math.max(0, actualGatewayFee - cap)
    : actualGatewayFee);

// Settlement
const amountReceived = CALLBACK.amount_received;
const settlementFee = Math.ceil(amountReceived * SETTLEMENT_PCT);
const wikuBank = amountReceived - settlementFee;

console.log('╔════════════════════════════════════════════╗');
console.log('║  SIMULASI INV-68155319238                 ║');
console.log('║  Vendor: userId 12582                     ║');
console.log('║  Policy: FULL                             ║');
console.log('║  Member: 13578 (harga Rp 149.000)         ║');
console.log('╠════════════════════════════════════════════╣');
console.log('║  DATA CALLBACK TRIPAY:                    ║');
console.log(`║    total_amount:  Rp ${CALLBACK.total_amount.toLocaleString('id-ID').padStart(10)}  ║`);
console.log(`║    total_fee:     Rp ${CALLBACK.total_fee.toLocaleString('id-ID').padStart(10)}  ║`);
console.log(`║    amount_received:Rp ${CALLBACK.amount_received.toLocaleString('id-ID').padStart(10)}  ║`);
console.log('╠════════════════════════════════════════════╣');
console.log('║  KOREKSI DI BACKEND (receiveNotif):       ║');
console.log(`║    adminFee  ${String(INVOICE.adminFee_old).padStart(8)} → ${String(adjustedAdminFee).padEnd(8)} (sesuai MDR)  ║`);
console.log(`║    gatewayFee ${String(INVOICE.gatewayFee_old).padStart(8)} → ${String(adjustedGatewayFee).padEnd(8)} (MDR real)   ║`);
console.log(`║    uniqueCode  ${'0'.padStart(8)} → 0                        ║`);
console.log('╠════════════════════════════════════════════╣');
console.log('║  KE VENDOR:                               ║');
console.log(`║    totalAmount:    Rp ${INVOICE.totalAmount.toLocaleString('id-ID').padStart(10)}  ║`);
console.log(`║    netIncrement:   Rp ${netIncrement.toLocaleString('id-ID').padStart(10)} (balance_pending)  ║`);
console.log('╠════════════════════════════════════════════╣');
console.log('║  KE WIKU:                                 ║');
console.log(`║    amount_received:Rp ${amountReceived.toLocaleString('id-ID').padStart(10)}  ║`);
console.log(`║    settlement 1%:  Rp ${settlementFee.toLocaleString('id-ID').padStart(10)}  ║`);
console.log(`║    Wiku di bank:   Rp ${wikuBank.toLocaleString('id-ID').padStart(10)}  ║`);
console.log(`║    Wiku keep:      Rp ${(wikuBank - netIncrement).toLocaleString('id-ID').padStart(10)}  ║`);
console.log('╠════════════════════════════════════════════╣');
console.log(`║  MODAL INVOICE (netAmount):                ║`);
console.log(`║    rumus: totalAmount + adminFee - gatewayFee  ║`);
console.log(`║    OLD: 149.000 + 3.340 - 3.340 = ${(149000+3340-3340).toLocaleString('id-ID').padStart(10)}  ║`);
console.log(`║    NEW: 149.000 + ${String(adjustedAdminFee).padStart(5)} - ${String(adjustedGatewayFee).padStart(5)} = ${(149000+adjustedAdminFee-adjustedGatewayFee).toLocaleString('id-ID').padStart(10)}  ║`);
console.log('╠════════════════════════════════════════════╣');
console.log(`║  KESIMPULAN:                               ║`);
console.log(`║  FULL: vendor dapat Rp ${netIncrement.toLocaleString('id-ID')} ✅         ║`);
console.log(`║  Wiku untung: Rp ${(wikuBank - netIncrement + 1000).toLocaleString('id-ID')}/transaksi ✅  ║`);
console.log('╚════════════════════════════════════════════╝');
